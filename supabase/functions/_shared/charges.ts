// Keep charge labels verbatim: precedent matching depends on stable phrasing.
export const CODE_CHARGES = [
  // An Endless Stream of AI Slop (arXiv:2603.27249): A setTimeout delays a race instead of fixing synchronization.
  "Reckless Use of a Timeout as Duct Tape",
  // An Endless Stream of AI Slop (arXiv:2603.27249): Casting to any silences a type error without fixing the mismatch.
  "Obstruction of Type Checking by Way of Any",
  // An Endless Stream of AI Slop (arXiv:2603.27249): Tests are rewritten to accept broken behavior.
  "Witness Tampering with the Test Suite",
  // An Endless Stream of AI Slop (arXiv:2603.27249): Methods are deleted instead of repaired.
  "Disappearance of a Method Under Investigation",
  // AI Slop and the Software Commons (arXiv:2604.16754v3): Mock fixtures conceal an integration with a made-up service.
  "Conspiracy to Mock an Imaginary API",
  // Maintainer-Identified AI Slop PRs (arXiv:2611.15159v1): Maintainers cited changes that failed to compile.
  "Failure to Appear at Compile Time",
  // Maintainer-Identified AI Slop PRs (arXiv:2611.15159v1): Contributors submitted speculative fixes for impossible execution paths.
  "Prosecution of a Bug That Cannot Occur",
  // Maintainer-Identified AI Slop PRs (arXiv:2611.15159v1): Maintainers flagged changes that left implementation for later.
  "Impersonating an Implementation with a TODO",
  // Maintainer-Identified AI Slop PRs (arXiv:2611.15159v1): Maintainers flagged changes too large for a human to review.
  "Felony Diff Bloat",
  // muris11/anti-ai-slop (antislop-code): Comments restate what the adjacent code already makes clear.
  "Aggravated Narration of the Obvious",
] as const

export const DESIGN_CHARGES = [
  // muris11/anti-ai-slop (R-01): Default gradients do not serve brand identity or visual hierarchy.
  "Unauthorized Deployment of the Purple Gradient",
  // muris11/anti-ai-slop (R-10): Frosted-glass effects cover the nav, cards, modals, and sidebar alike.
  "Glassmorphism in Excess of the Legal Limit",
  // muris11/anti-ai-slop (Layout & Components): Identical cards and section rhythms erase meaningful hierarchy.
  "Uncanny Symmetry Without Purpose",
  // muris11/anti-ai-slop (R-05): A bento mosaic is used as a default rather than being driven by content.
  "Unlawful Assembly of Bento Boxes",
  // muris11/anti-ai-slop (Visual & Color): Skeleton placeholders are passed off as a product screenshot.
  "Impersonating a Product with a Skeleton",
  // muris11/anti-ai-slop (Decorative Elements): Sparkle icons decorate controls without conveying meaning.
  "Unlicensed Discharge of Decorative Sparkles",
  // muris11/anti-ai-slop (Layout & Components): Mobile layouts clip content or let elements spill off-screen.
  "Reckless Endangerment of the Mobile Viewport",
  // muris11/anti-ai-slop (Accessibility): Text blends into its background instead of remaining legible.
  "Concealment of Text by Low Contrast",
  // muris11/anti-ai-slop (Layout & Components): A middle pricing tier is automatically given a “Most Popular” badge.
  "Presumption of Popularity in the Middle Tier",
  // dislop-ai/dislop (Awesome Anti-Slop, diagram-design entry): Heavy drop shadows distract from diagram content.
  "Aggravated Shadowing of a Diagram",
] as const

export const TEXT_CHARGES = [
  // Measuring AI “Slop” in Text (arXiv:2509.19163): The factuality category flags invented details and inaccurate claims.
  "Hallucinated Specificity in the First Degree",
  // Measuring AI “Slop” in Text (arXiv:2509.19163): Low information density means many words convey little substance.
  "Grand Larceny of the Reader's Time",
  // Measuring AI “Slop” in Text (arXiv:2509.19163): Irrelevant passages stray from the question or task.
  "Failure to Answer the Question Before the Court",
  // Measuring AI “Slop” in Text (arXiv:2509.19163): Excessive formality makes the tone inappropriate for its context.
  "Felony Formality in Casual Conversation",
  // SlopShape (arXiv:2609.15369): The self-announcing commercial post narrates its own outline before getting to the point.
  "Unlawful Announcement of the Article's Agenda",
  // SlopShape (arXiv:2609.15369): The template closes by restating the thesis rather than advancing the argument.
  "Recidivist Restatement of the Thesis",
  // SlopShape (arXiv:2609.15369): Commercial posts stage a predictable contrast against a legacy way of working.
  "Habitually Putting the Old Way on Trial",
  // SlopBench (arXiv:2609.33905): Low variation in paragraph length flattens the rhythm of prose.
  "Breaking and Entering in Perfect Paragraph Meter",
  // SlopBench (arXiv:2609.33905): Disproportionate em-dash use is a corpus-relative tell, not a rule against single uses.
  "Aggravated Em-Dash Trafficking",
  // dislop-ai/dislop (Awesome Anti-Slop, EQ-Bench entry): Frequent trigrams expose repeated stock phrasing.
  "Serial Recycling of Stock Phrases",
] as const

export type Category = "code" | "design" | "text"

export const CHARGES = {
  code: CODE_CHARGES,
  design: DESIGN_CHARGES,
  text: TEXT_CHARGES,
} as const satisfies Record<Category, readonly string[]>
