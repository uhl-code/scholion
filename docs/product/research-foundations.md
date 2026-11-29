# Research foundations: how scholars work best

This document links findings about writing, thinking and focus to concrete design decisions. Evidence strength is graded honestly:

- **Strong** — meta-analyses or many consistent experiments.
- **Moderate** — several experiments or one solid meta-analysis with caveats.
- **Limited** — single studies, preprints, small samples or contested results.
- **Practice** — established practice without much controlled evidence.

The app must never overclaim. Product copy may say "helps many people" but not "scientifically proven to make you better".

## Findings and what Scholion does with them

| # | Finding | Strength | Design consequence | Features |
|---|---|---|---|---|
| 1 | Preparing an outline before writing improved text quality; a *mental* outline helped as much as a written one, so the benefit comes from separating planning from formulating, not from external storage (Kellogg 1988). Planning before writing is consistently linked to better texts in later studies. | Moderate | The outline ("Skizze") is the home of every project. Planning and formulating are separate views, joined by one action ("Ausformulieren"). | SKZ-01, SKZ-05, SKZ-10, TXT-02 |
| 2 | Writing is a recursive cycle of planning, translating and reviewing, not a linear pipeline (Flower & Hayes 1981). | Moderate (theory) | Phases are lenses, never gates. Every view is reachable at any time. | Workflow model |
| 3 | Composing a rough rather than a polished first draft did not change quality (Kellogg 1988). | Moderate | Neither style is enforced. Sentence history and variants remove the fear of losing a good phrasing, which lowers perfectionism. | VER-02, VER-04 |
| 4 | Explaining each step to oneself improves understanding (self-explanation effect; Chi et al. 1989). | Strong | Derivations require a justification per step; arguments carry a reason type; debates ask for one's own position with reasons. | DRV-01, DEB-01, ARG-01 |
| 5 | Courses using computer-supported argument mapping produced larger critical-thinking gains (about 0.7 SD) than typical instruction (about 0.3 SD) (Twardy 2004); explicit critical-thinking instruction shows a small positive average effect, g ≈ 0.30 (Abrami et al. 2015). Much argument-mapping evidence comes from its proponents. | Moderate | Disputes and arguments are first-class objects with a map view, but the map is optional and never required. | DEB-01…04 |
| 6 | Concept and knowledge maps support learning and retention (Nesbit & Adesope 2006). | Moderate | A spatial canvas exists for clustering and seeing relations, connected to the outline. | CAN-01…04 |
| 7 | Working memory is limited; extraneous load hurts performance (Sweller 1988). | Strong | Minimal chrome, one primary action per view, progressive disclosure, consistent object appearance everywhere. | UX principles |
| 8 | Interrupted people compensate by working faster but with more stress (Mark, Gudith & Klocke 2008); attention lingers on the previous task ("attention residue", Leroy 2009). | Moderate | No notifications or badges; focus mode; a parking lot captures stray thoughts in two keystrokes without leaving the current task. | SKZ-07, TXT-09, FOC-01 |
| 9 | Making a concrete plan for an unfinished goal removes its intrusive cognitive effects, even before the goal is done (Masicampo & Baumeister 2011). | Moderate | Parking lot, open-questions list, and a "next step" note at the end of every session; the "Where was I?" card on return. | SKZ-07, FOC-01, FOC-02 |
| 10 | Implementation intentions ("when X, I will do Y") improve goal attainment, d ≈ 0.65 (Gollwitzer & Sheeran 2006). | Strong | Starting a focus session asks *what exactly*, *when* and *where*, in one line. | FOC-01 |
| 11 | Monitoring goal progress promotes attainment, d⁺ ≈ 0.40; effects are larger when progress is physically recorded (Harkin et al. 2016). | Strong | Progress is recorded inside the project: section status, word budgets, words per day. Private, never shared, never shaming. | FOC-03, TXT-10 |
| 12 | Regular, scheduled writing increased output and the number of new ideas (Boice 1983; re-analysis Krashen 2002), but the universal "write every day" rule is weakly supported beyond Boice (Sword 2016). | Limited | Support regular short sessions; never enforce daily writing; no streaks. | FOC-01, FOC-03 |
| 13 | Systematic (Pomodoro-style) breaks showed mood and efficiency benefits versus self-regulated breaks in one study (Biwer et al. 2023); later studies found self-regulated breaks equal or better for mood (Smits et al. 2025; *Behavioral Sciences* 2026). | Limited / mixed | A timer exists but is optional; both fixed intervals and free sessions are offered; default is no timer. | FOC-01 |
| 14 | Users want to start working immediately and skip manuals (the "paradox of the active user", Carroll & Rosson 1987). | Practice / moderate | Zero-setup start, learning by doing, just-in-time hints instead of a manual. | HELP-01…03 |
| 15 | Knowledge workers with higher confidence in generative AI report less critical thinking; higher self-confidence goes with more (Lee et al. 2025, n = 319). | Limited / moderate | AI is framed as a reviewer; every AI change is shown as a diff that the user accepts or rejects; provenance is visible. | AI-03, VER-08 |
| 16 | Essay writing with an LLM went with lower neural engagement, weaker recall of one's own text and lower sense of ownership; participants who first wrote alone and then used the LLM stayed more engaged (Kosmyna et al. 2025, preprint, n = 54). | Limited | "Think first" nudge: before asking an AI, the user can note their own expectation; packs are designed for critique, not ghostwriting. | AI-05, AI-06 |
| 17 | Writing-to-learn has small average effects that grow when prompts invite metacognition (Bangert-Drowns, Hurley & Wilkinson 2004). | Moderate | Empty states ask metacognitive questions: "What is the key statement of this section?", "Which objection is strongest?" | SKZ-05, RF-01 |
| 18 | Atomic, linked notes (Zettelkasten) are an established scholarly practice (Luhmann 1981; Ahrens 2017) with little controlled evidence. | Practice | Notes with links and backlinks exist but are never required. | NOTE-01 |
| 19 | People systematically underestimate how long tasks take (planning fallacy; Buehler, Griffin & Ross 1994). | Strong | Backward planning from the deadline adds buffers and recalculates from the user's actual pace. | FOC-04 |
| 20 | Comfortable reading needs a moderate line length of roughly 45–75 characters (typographic practice, Bringhurst). | Practice | The writing column defaults to about 66 characters; adjustable. | TXT-09 |

## Rules derived for the whole product

1. **Separate planning from formulating**, connect them with one gesture.
2. **Make reasons explicit** wherever a claim, step or position appears.
3. **Offload, then protect focus**: capture anything in two keystrokes, then hide it.
4. **Record progress privately**; never gamify pressure.
5. **The user writes first, AI critiques second**; all AI output is reviewed and labelled.
6. **Teach by doing**; help appears where and when it is needed.
7. **Never claim more than the evidence supports** in product copy and help texts.

## References

- Abrami, P. C., Bernard, R. M., Borokhovski, E., Waddington, D. I., Wade, C. A., & Persson, T. (2015). Strategies for teaching students to think critically: A meta-analysis. *Review of Educational Research, 85*(2), 275–314.
- Ahrens, S. (2017). *How to take smart notes*. CreateSpace.
- Bangert-Drowns, R. L., Hurley, M. M., & Wilkinson, B. (2004). The effects of school-based writing-to-learn interventions on academic achievement: A meta-analysis. *Review of Educational Research, 74*(1), 29–58.
- Biwer, F., Wiradhany, W., oude Egbrink, M. G. A., & de Bruin, A. B. H. (2023). Understanding effort regulation: Comparing "Pomodoro" breaks and self-regulated breaks. *British Journal of Educational Psychology, 93*(S2), 353–367.
- Boice, R. (1983). Contingency management in writing and the appearance of creative ideas: Implications for the treatment of writing blocks. *Behaviour Research and Therapy, 21*(5), 537–543.
- Buehler, R., Griffin, D., & Ross, M. (1994). Exploring the "planning fallacy": Why people underestimate their task completion times. *Journal of Personality and Social Psychology, 67*(3), 366–381.
- Carroll, J. M., & Rosson, M. B. (1987). Paradox of the active user. In J. M. Carroll (Ed.), *Interfacing thought*. MIT Press.
- Chi, M. T. H., Bassok, M., Lewis, M. W., Reimann, P., & Glaser, R. (1989). Self-explanations: How students study and use examples in learning to solve problems. *Cognitive Science, 13*(2), 145–182.
- Flower, L., & Hayes, J. R. (1981). A cognitive process theory of writing. *College Composition and Communication, 32*(4), 365–387.
- Gollwitzer, P. M., & Sheeran, P. (2006). Implementation intentions and goal achievement: A meta-analysis of effects and processes. *Advances in Experimental Social Psychology, 38*, 69–119.
- Harkin, B., Webb, T. L., Chang, B. P. I., Prestwich, A., Conner, M., Kellar, I., Benn, Y., & Sheeran, P. (2016). Does monitoring goal progress promote goal attainment? A meta-analysis of the experimental evidence. *Psychological Bulletin, 142*(2), 198–229.
- Kellogg, R. T. (1988). Attentional overload and writing performance: Effects of rough draft and outline strategies. *Journal of Experimental Psychology: Learning, Memory, and Cognition, 14*(2), 355–365.
- Kosmyna, N., et al. (2025). *Your brain on ChatGPT: Accumulation of cognitive debt when using an AI assistant for essay writing task*. arXiv:2506.08872 (preprint).
- Krashen, S. (2002). Optimal levels of writing management: A re-analysis of Boice (1983). *Education, 122*(3), 605–608.
- Lee, H.-P., Sarkar, A., Tankelevitch, L., Drosos, I., Rintel, S., Banks, R., & Wilson, N. (2025). The impact of generative AI on critical thinking: Self-reported reductions in cognitive effort and confidence effects from a survey of knowledge workers. *CHI '25*, Article 1121. https://doi.org/10.1145/3706598.3713778
- Leroy, S. (2009). Why is it so hard to do my work? The challenge of attention residue when switching between work tasks. *Organizational Behavior and Human Decision Processes, 109*(2), 168–181.
- Luhmann, N. (1981). Kommunikation mit Zettelkästen. Ein Erfahrungsbericht. In H. Baier, H. M. Kepplinger & K. Reumann (Eds.), *Öffentliche Meinung und sozialer Wandel* (pp. 222–228). Westdeutscher Verlag.
- Mark, G., Gudith, D., & Klocke, U. (2008). The cost of interrupted work: More speed and stress. *Proceedings of CHI 2008*, 107–110.
- Masicampo, E. J., & Baumeister, R. F. (2011). Consider it done! Plan making can eliminate the cognitive effects of unfulfilled goals. *Journal of Personality and Social Psychology, 101*(4), 667–683.
- Nesbit, J. C., & Adesope, O. O. (2006). Learning with concept and knowledge maps: A meta-analysis. *Review of Educational Research, 76*(3), 413–448.
- Smits, E. J. C., Wenzel, N., & de Bruin, A. (2025). Investigating the effectiveness of self-regulated, Pomodoro, and Flowtime break-taking techniques among students. *Behavioral Sciences, 15*(7), 861.
- *When to take a break: Comparing effects of systematic short (Pomodoro) and self-regulated breaks on subjective experience and actual learning* (2026). *Behavioral Sciences, 16*(7), 1158. https://doi.org/10.3390/bs16071158
- Sweller, J. (1988). Cognitive load during problem solving: Effects on learning. *Cognitive Science, 12*(2), 257–285.
- Sword, H. (2016). "Write every day!": A mantra dismantled. *International Journal for Academic Development, 21*(4), 312–322.
- Twardy, C. R. (2004). Argument maps improve critical thinking. *Teaching Philosophy, 27*(2), 95–116.
