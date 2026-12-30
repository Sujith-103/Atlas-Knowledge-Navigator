export const ATLAS_EASE = [0.22, 1, 0.36, 1] as const;

export const ATLAS_GSAP_EASE = "power3.out";

export const ATLAS_VIEWPORT = {
  once: true,
  amount: 0.22,
} as const;

export const ATLAS_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 26,
  mass: 0.8,
};
