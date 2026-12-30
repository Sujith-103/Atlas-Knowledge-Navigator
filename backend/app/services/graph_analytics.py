from __future__ import annotations

import math
import re
from collections import defaultdict, deque
from typing import Any


def normalize_token_set(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    stop = {"the", "and", "of", "for", "in", "to", "a", "an", "with", "on", "by"}
    return {t for t in tokens if len(t) > 1 and t not in stop}


def build_acronym(text: str) -> str:
    words = [w for w in re.findall(r"[A-Za-z0-9]+", text) if w]
    if len(words) < 2:
        return ""
    return "".join(w[0] for w in words).lower()


def cosine_similarity(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (na * nb)))


def find_duplicate_candidates(
    entities: list[dict[str, Any]],
    *,
    min_score: float = 0.62,
    limit: int = 25,
    semantic_pairs: dict[frozenset[str], float] | None = None,
) -> list[dict[str, Any]]:
    """
    Identify probable duplicate entities WITHOUT auto-merging blindly.
    Combines normalized name containment, acronym equivalence, token Jaccard,
    and semantic vector cosine similarity when embeddings are available.
    """
    candidates: list[dict[str, Any]] = []
    n = len(entities)
    for i in range(n):
        a = entities[i]
        a_norm = (a.get("normalized_name") or a.get("label", "")).strip().lower()
        a_toks = normalize_token_set(a.get("label", ""))
        a_acr = build_acronym(a.get("label", ""))
        a_emb = a.get("embedding")
        a_cat = a.get("category", "concept")

        for j in range(i + 1, n):
            b = entities[j]
            b_norm = (b.get("normalized_name") or b.get("label", "")).strip().lower()
            b_toks = normalize_token_set(b.get("label", ""))
            b_acr = build_acronym(b.get("label", ""))
            b_emb = b.get("embedding")
            b_cat = b.get("category", "concept")

            reasons: list[str] = []
            lexical_score = 0.0
            if a_norm == b_norm:
                lexical_score = 1.0
                reasons.append("identical normalized name")
            elif a_acr and a_acr == b_norm:
                lexical_score = 0.92
                reasons.append("acronym match")
            elif b_acr and b_acr == a_norm:
                lexical_score = 0.92
                reasons.append("acronym match")
            elif a_toks and b_toks:
                inter = len(a_toks & b_toks)
                union = len(a_toks | b_toks)
                jaccard = inter / max(union, 1)
                if jaccard >= 0.5:
                    lexical_score = jaccard * 0.85
                    reasons.append(f"shared tokens ({inter}/{union})")
                elif a_norm in b_norm or b_norm in a_norm:
                    if min(len(a_norm), len(b_norm)) >= 4:
                        lexical_score = 0.58
                        reasons.append("substring overlap")

            if semantic_pairs is not None:
                sem_score = semantic_pairs.get(frozenset((a["id"], b["id"])), 0.0)
            else:
                sem_score = cosine_similarity(a_emb, b_emb)
            if sem_score >= 0.78:
                reasons.append(f"high semantic similarity ({sem_score:.2f})")

            # Require either strong acronym/name match OR combined lexical + semantic support
            # (never blindly flag unrelated same-length names)
            category_bonus = 0.06 if a_cat == b_cat else -0.05
            combined = max(
                lexical_score * 0.68 + sem_score * 0.32,
                sem_score if sem_score >= 0.9 else 0.0,
            ) + category_bonus
            combined = max(0.0, min(1.0, combined))

            if combined >= min_score and reasons:
                candidates.append(
                    {
                        "entity_a_id": a["id"],
                        "entity_a_label": a["label"],
                        "entity_a_category": a_cat,
                        "entity_b_id": b["id"],
                        "entity_b_label": b["label"],
                        "entity_b_category": b_cat,
                        "lexical_score": round(lexical_score, 3),
                        "semantic_similarity": round(sem_score, 3),
                        "combined_score": round(combined, 3),
                        "same_category": a_cat == b_cat,
                        "reasons": reasons,
                        "recommendation": "review_merge" if combined >= 0.78 else "verify_manually",
                    }
                )

    candidates.sort(key=lambda c: c["combined_score"], reverse=True)
    return candidates[:limit]


def detect_communities(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Compute both domain clusters (from extracted `cluster` label) AND
    community clusters (connected components + label propagation).
    """
    adj: dict[str, set[str]] = defaultdict(set)
    for n in nodes:
        adj[n["id"]]
    for e in edges:
        if e["source"] != e["target"]:
            adj[e["source"]].add(e["target"])
            adj[e["target"]].add(e["source"])

    # Deterministic label propagation (up to 12 passes)
    labels: dict[str, str] = {n["id"]: n["id"] for n in nodes}
    ordered_ids = sorted(n["id"] for n in nodes)
    for _ in range(12):
        changed = False
        for nid in ordered_ids:
            neighbors = sorted(adj[nid])
            if not neighbors:
                continue
            counts: dict[str, int] = defaultdict(int)
            for nb in neighbors:
                counts[labels[nb]] += 1
            best_label = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
            if best_label != labels[nid]:
                labels[nid] = best_label
                changed = True
        if not changed:
            break

    # Domain clustering summary
    domain_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    node_domain: dict[str, str] = {}
    for n in nodes:
        dom = (n.get("cluster") or "General").strip()
        domain_groups[dom].append(n)
        node_domain[n["id"]] = dom

    cross_cluster_edges: list[dict[str, Any]] = []
    internal_counts: dict[str, int] = defaultdict(int)
    bridge_counts: dict[str, int] = defaultdict(int)
    for e in edges:
        d_s = node_domain.get(e["source"])
        d_t = node_domain.get(e["target"])
        if d_s and d_t:
            if d_s == d_t:
                internal_counts[d_s] += 1
            else:
                cross_cluster_edges.append(
                    {
                        "edge_id": e["id"],
                        "source": e["source"],
                        "target": e["target"],
                        "relation": e["relation"],
                        "source_cluster": d_s,
                        "target_cluster": d_t,
                    }
                )
                bridge_counts[d_s] += 1
                bridge_counts[d_t] += 1

    palette = ["#8B5CF6", "#06B6D4", "#3B82F6", "#10B981", "#EC4899", "#F59E0B", "#6366F1", "#0EA5E9"]
    domain_clusters = []
    for idx, (name, members) in enumerate(sorted(domain_groups.items(), key=lambda kv: (-len(kv[1]), kv[0]))):
        m_count = len(members)
        possible = max(m_count * (m_count - 1) / 2, 1)
        domain_clusters.append(
            {
                "id": f"domain:{name}",
                "name": name,
                "mode": "domain",
                "color": palette[idx % len(palette)],
                "node_count": m_count,
                "node_ids": [m["id"] for m in members],
                "internal_edges": internal_counts[name],
                "bridge_edges": bridge_counts[name],
                "density": round(internal_counts[name] / possible, 3),
            }
        )

    # Community clustering summary
    comm_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    node_by_id = {n["id"]: n for n in nodes}
    for nid, lbl in labels.items():
        if nid in node_by_id:
            comm_groups[lbl].append(node_by_id[nid])

    communities = []
    for idx, (_, members) in enumerate(sorted(comm_groups.items(), key=lambda kv: (-len(kv[1]), kv[0]))):
        # Name community after its highest-degree member
        top = max(members, key=lambda m: (len(adj[m["id"]]), m["label"]))
        m_ids = {m["id"] for m in members}
        internal = sum(1 for e in edges if e["source"] in m_ids and e["target"] in m_ids)
        bridges = sum(1 for e in edges if (e["source"] in m_ids) ^ (e["target"] in m_ids))
        communities.append(
            {
                "id": f"comm:{top['id']}",
                "name": f"{top['label']} Community",
                "mode": "community",
                "color": palette[(idx + 2) % len(palette)],
                "node_count": len(members),
                "node_ids": [m["id"] for m in members],
                "internal_edges": internal,
                "bridge_edges": bridges,
                "density": round(internal / max(len(members) * (len(members) - 1) / 2, 1), 3),
            }
        )

    return {
        "domain_clusters": domain_clusters,
        "communities": communities,
        "cross_cluster_edges": cross_cluster_edges,
    }


def shortest_path(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    source_id: str,
    target_id: str,
) -> dict[str, Any]:
    """Undirected BFS shortest path returning exact node IDs, edge IDs, and hops."""
    node_map = {n["id"]: n for n in nodes}
    if source_id not in node_map or target_id not in node_map:
        return {"found": False, "node_ids": [], "edge_ids": [], "hops": 0, "steps": []}
    if source_id == target_id:
        return {"found": True, "node_ids": [source_id], "edge_ids": [], "hops": 0, "steps": []}

    adj: dict[str, list[tuple[str, dict[str, Any]]]] = defaultdict(list)
    for e in edges:
        adj[e["source"]].append((e["target"], e))
        adj[e["target"]].append((e["source"], e))

    queue: deque[str] = deque([source_id])
    prev: dict[str, tuple[str, dict[str, Any]] | None] = {source_id: None}

    while queue:
        cur = queue.popleft()
        if cur == target_id:
            break
        for nxt, edge in adj[cur]:
            if nxt not in prev:
                prev[nxt] = (cur, edge)
                queue.append(nxt)

    if target_id not in prev:
        return {"found": False, "node_ids": [], "edge_ids": [], "hops": 0, "steps": []}

    node_ids: list[str] = []
    edge_ids: list[str] = []
    steps: list[dict[str, Any]] = []
    cur: str | None = target_id
    while cur is not None:
        node_ids.append(cur)
        parent = prev[cur]
        if parent is not None:
            p_id, edge = parent
            edge_ids.append(edge["id"])
            steps.append(
                {
                    "from_id": p_id,
                    "from_label": node_map[p_id]["label"],
                    "relation": edge["relation"],
                    "to_id": cur,
                    "to_label": node_map[cur]["label"],
                    "edge_id": edge["id"],
                    "evidence": edge.get("evidence") or "",
                }
            )
            cur = p_id
        else:
            cur = None

    node_ids.reverse()
    edge_ids.reverse()
    steps.reverse()
    return {
        "found": True,
        "node_ids": node_ids,
        "edge_ids": edge_ids,
        "hops": len(edge_ids),
        "steps": steps,
    }


def detect_knowledge_gaps(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    *,
    entity_embeddings: dict[str, list[float]] | None = None,
    precomputed_suggestions: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Experimental algorithmic gap detection.
    Explicitly distinguishes algorithmic suggestions from verified graph facts.
    """
    degree: dict[str, int] = {n["id"]: 0 for n in nodes}
    existing_pairs: set[frozenset[str]] = set()
    for e in edges:
        if e["source"] in degree:
            degree[e["source"]] += 1
        if e["target"] in degree:
            degree[e["target"]] += 1
        existing_pairs.add(frozenset((e["source"], e["target"])))

    isolated_nodes = [
        {
            "node_id": n["id"],
            "label": n["label"],
            "cluster": n.get("cluster") or "General",
            "category": n.get("category") or "concept",
            "kind": "verified_observation",
            "reason": "No verified relationships connect this node yet.",
        }
        for n in nodes
        if degree.get(n["id"], 0) == 0
    ]

    low_evidence_concepts = [
        {
            "node_id": n["id"],
            "label": n["label"],
            "documents_indexed": int(n.get("documentsIndexed") or 1),
            "confidence": float(n.get("confidence") or 0.85),
            "kind": "verified_observation",
            "reason": "Supported by only 1 document or low extraction confidence.",
        }
        for n in nodes
        if int(n.get("documentsIndexed") or 1) <= 1 and float(n.get("confidence") or 0.85) < 0.82
    ]

    cluster_info = detect_communities(nodes, edges)
    weakly_connected_clusters = [
        {
            "cluster": c["name"],
            "node_count": c["node_count"],
            "bridge_edges": c["bridge_edges"],
            "node_ids": c["node_ids"],
            "kind": "verified_observation",
            "reason": "Cluster has zero or only one cross-cluster bridge relationship.",
        }
        for c in cluster_info["domain_clusters"]
        if c["bridge_edges"] <= 1 and c["node_count"] >= 2
    ]

    # Suggest potential missing links using pgvector SQL similarity (preferred) or in-memory fallback
    suggested_links: list[dict[str, Any]] = []
    if precomputed_suggestions is not None:
        suggested_links = list(precomputed_suggestions)[:12]
    elif entity_embeddings:
        node_map = {n["id"]: n for n in nodes}
        emb_ids = [nid for nid in sorted(entity_embeddings.keys()) if nid in node_map]
        for i in range(len(emb_ids)):
            a_id = emb_ids[i]
            for j in range(i + 1, len(emb_ids)):
                b_id = emb_ids[j]
                if frozenset((a_id, b_id)) in existing_pairs:
                    continue
                sim = cosine_similarity(entity_embeddings[a_id], entity_embeddings[b_id])
                if sim >= 0.72:
                    suggested_links.append(
                        {
                            "source_id": a_id,
                            "source_label": node_map[a_id]["label"],
                            "target_id": b_id,
                            "target_label": node_map[b_id]["label"],
                            "similarity": round(sim, 3),
                            "kind": "algorithmic_suggestion",
                            "disclaimer": "Algorithmic similarity suggestion — not yet verified by an extracted relationship.",
                        }
                    )
        suggested_links.sort(key=lambda s: s["similarity"], reverse=True)
        suggested_links = suggested_links[:12]

    low_coverage_topics = [
        {
            "cluster": c["name"],
            "node_count": c["node_count"],
            "avg_docs": round(
                sum(
                    int(n.get("documentsIndexed") or 1)
                    for n in nodes
                    if (n.get("cluster") or "General").strip() == c["name"]
                )
                / max(c["node_count"], 1),
                2,
            ),
            "kind": "algorithmic_suggestion",
            "reason": "Topic cluster appears in limited document coverage.",
        }
        for c in cluster_info["domain_clusters"]
        if c["node_count"] <= 2
    ]

    return {
        "isolated_nodes": isolated_nodes,
        "weakly_connected_clusters": weakly_connected_clusters,
        "low_evidence_concepts": low_evidence_concepts[:15],
        "missing_relationship_suggestions": suggested_links,
        "low_coverage_topics": low_coverage_topics,
        "summary": {
            "total_nodes": len(nodes),
            "total_edges": len(edges),
            "isolated_count": len(isolated_nodes),
            "weak_cluster_count": len(weakly_connected_clusters),
            "suggestion_count": len(suggested_links),
        },
    }
