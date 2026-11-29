---
id: sec-qax4s4m9
title: Derivation
status: drafted
targetWords: 700
---

# 2. Derivation {#sec-qax4s4m9}

::: key
A body escapes exactly when its mechanical energy is not negative; at the surface this gives v_e = √(2GM/R).
:::

::: sketch
- ![[derivations/drv-60qwg7xy]] ^blk-ga9ejqbc
- [$] $v_\mathrm{e} = \sqrt{2GM/R}$ ^blk-1921w563
- [!] m cancels, so the result does not depend on the projectile's mass ^blk-1hjs5xjm
- [!] The launch direction does not enter the energy; any direction works if the path clears the body ^blk-sk3tq9ew
- [e] Earth: 11.19 km/s ^blk-evn339v6
:::

Consider a projectile of mass $m$ launched with speed $v_0$ from the surface of a spherical body of mass $M$ and radius $R$. After launch only gravity acts on it, so its mechanical energy ^par-ga59w85k

$$E = \tfrac{1}{2} m v^2 - \frac{G M m}{r}$$ {#eqn-caazpvpg}

is conserved, where $r$ is the distance from the centre of the body and the potential energy is chosen to vanish at infinity. ^par-q8gf2b3e

A body escapes if it reaches arbitrarily large distances. As $r \to \infty$ the potential term in [[#eqn-caazpvpg]] vanishes and only kinetic energy remains, which cannot be negative. Escape is therefore possible exactly when $E \ge 0$. Evaluating the energy at launch, where $r = R$, gives the condition ^par-m5vnx53a

$$v_0 \ge v_\mathrm{e} = \sqrt{\frac{2 G M}{R}}$$ {#eqn-0e756a88}

The mass $m$ has cancelled: a grain of sand and a spacecraft need the same launch speed. The launch direction does not appear either, because energy is a scalar; any direction works as long as the path does not intersect the body. ^par-sz2kw9fq

For the Earth, with $G = 6.674 \times 10^{-11}\,\mathrm{m^3\,kg^{-1}\,s^{-2}}$, $M = 5.972 \times 10^{24}\,\mathrm{kg}$ and the mean radius $R = 6.371 \times 10^{6}\,\mathrm{m}$, [[#eqn-0e756a88]] gives $v_\mathrm{e} \approx 11.19\,\mathrm{km\,s^{-1}}$. [[#tbl-p9ks8j6a]] lists the values for other bodies. ^par-vaztwmpd

::: {.table #tbl-p9ks8j6a}
| Body | $GM$ (m³ s⁻²) | Mean radius (km) | $v_\mathrm{e}$ (km s⁻¹) |
|---|---|---|---|
| Moon | 4.903 × 10¹² | 1737.4 | 2.38 |
| Mars | 4.283 × 10¹³ | 3389.5 | 5.03 |
| Earth | 3.986 × 10¹⁴ | 6371.0 | 11.19 |
| Jupiter | 1.267 × 10¹⁷ | 69 911 | 60.2 |
| Sun | 1.327 × 10²⁰ | 695 700 | 617.7 |

Escape velocities from [[#eqn-0e756a88]], computed with standard gravitational parameters and mean radii; values rounded.
:::
