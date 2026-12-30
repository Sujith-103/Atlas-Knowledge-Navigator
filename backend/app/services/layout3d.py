from __future__ import annotations

import math


def compute_3d_layout(
    node_ids: list[str],
    edges: list[tuple[str, str]],
    iterations: int = 85,
    radius: float = 5.4,
) -> dict[str, tuple[float, float, float]]:
    """Deterministic 3D spherical initialization + force-directed refinement."""
    n = len(node_ids)
    if n == 0:
        return {}
    if n == 1:
        return {node_ids[0]: (0.0, 0.0, 0.0)}

    # Sort IDs for 100% deterministic initial coordinates across runs
    sorted_ids = sorted(node_ids)
    index_of = {nid: i for i, nid in enumerate(sorted_ids)}

    degree = [0] * n
    edge_indices: list[tuple[int, int]] = []
    for s, t in edges:
        if s in index_of and t in index_of and s != t:
            si, ti = index_of[s], index_of[t]
            edge_indices.append((si, ti))
            degree[si] += 1
            degree[ti] += 1

    # Fibonacci sphere initialization with highest-degree node near origin
    golden = math.pi * (3.0 - math.sqrt(5.0))
    pos: list[list[float]] = []
    max_deg = max(degree) if degree else 1

    for i in range(n):
        frac = (i + 0.5) / n
        y = 1.0 - 2.0 * frac
        ring = math.sqrt(max(0.0, 1.0 - y * y))
        theta = golden * i
        # Pull hub nodes slightly inward for visual hierarchy
        hub_pull = 0.25 if degree[i] == max_deg and max_deg >= 3 else (0.72 + 0.28 * (1.0 - degree[i] / max(max_deg, 1)))
        r = radius * hub_pull
        pos.append([
            math.cos(theta) * ring * r,
            y * r * 0.85,
            math.sin(theta) * ring * r,
        ])

    k = radius * math.pow(1.0 / max(n, 1), 1.0 / 3.0) * 1.15
    temp = radius * 0.22

    for _step in range(iterations):
        disp = [[0.0, 0.0, 0.0] for _ in range(n)]

        # Pairwise repulsion
        for i in range(n):
            xi, yi, zi = pos[i]
            for j in range(i + 1, n):
                dx = xi - pos[j][0]
                dy = yi - pos[j][1]
                dz = zi - pos[j][2]
                dist_sq = dx * dx + dy * dy + dz * dz + 0.04
                dist = math.sqrt(dist_sq)
                force = (k * k) / dist
                fx, fy, fz = (dx / dist) * force, (dy / dist) * force, (dz / dist) * force
                disp[i][0] += fx
                disp[i][1] += fy
                disp[i][2] += fz
                disp[j][0] -= fx
                disp[j][1] -= fy
                disp[j][2] -= fz

        # Edge attraction
        for si, ti in edge_indices:
            dx = pos[si][0] - pos[ti][0]
            dy = pos[si][1] - pos[ti][1]
            dz = pos[si][2] - pos[ti][2]
            dist = math.sqrt(dx * dx + dy * dy + dz * dz + 0.01)
            force = (dist * dist) / max(k, 0.25) * 0.28
            fx, fy, fz = (dx / dist) * force, (dy / dist) * force, (dz / dist) * force
            disp[si][0] -= fx
            disp[si][1] -= fy
            disp[si][2] -= fz
            disp[ti][0] += fx
            disp[ti][1] += fy
            disp[ti][2] += fz

        # Gentle centering gravity
        for i in range(n):
            pull = 0.06 if degree[i] == max_deg and max_deg >= 3 else 0.025
            disp[i][0] -= pos[i][0] * pull
            disp[i][1] -= pos[i][1] * pull
            disp[i][2] -= pos[i][2] * pull

            mag = math.sqrt(disp[i][0] ** 2 + disp[i][1] ** 2 + disp[i][2] ** 2) + 1e-6
            step_size = min(mag, temp)
            pos[i][0] += (disp[i][0] / mag) * step_size
            pos[i][1] += (disp[i][1] / mag) * step_size
            pos[i][2] += (disp[i][2] / mag) * step_size

        temp *= 0.96

    # Recenter and scale nicely into [-radius, +radius]
    cx = sum(p[0] for p in pos) / n
    cy = sum(p[1] for p in pos) / n
    cz = sum(p[2] for p in pos) / n
    max_r = max(
        math.sqrt((p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2) for p in pos
    ) or 1.0
    scale = radius / max_r

    return {
        sorted_ids[i]: (
            round((pos[i][0] - cx) * scale, 3),
            round((pos[i][1] - cy) * scale, 3),
            round((pos[i][2] - cz) * scale, 3),
        )
        for i in range(n)
    }
