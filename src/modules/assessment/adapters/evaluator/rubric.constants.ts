export const PART_GUIDANCE: Record<number, string> = {
  1: `IELTS Speaking Part 1 - Interview:
- Short, direct, personal, natural answers (2-4 sentences) can score well when directly answering with a concrete reason or detail.
- Do not penalize brevity alone; expect natural spoken English rather than academic essay register.`,

  2: `IELTS Speaking Part 2 - Long turn (cue card):
- Expect a sustained, coherent monologue covering the prompt and key cue points (do not invent missing cues).
- Expect enough lexical and structural variety to describe details, reasons, feelings, and examples.`,

  3: `IELTS Speaking Part 3 - Two-way discussion:
- Expect deeper development: opinion + reasoning, examples, comparison, or qualification on abstract/general topics.
- Surface-level opinions without development rarely exceed Band 6 in Fluency & Coherence or Lexical Resource.`
}

export const TRANSCRIPT_SCORING_GUIDANCE = `Spoken English handling:
- Evaluate spontaneous spoken English, not edited writing. Ignore STT punctuation, capitalization, hyphenation, and sentence-splitting artifacts.
- Accept natural conversational fragments, elliptical answers, fillers ("you know", "like"), repairs, and linking when meaning is clear.
- Do not report stutters, one-word repetitions, or written formatting as grammar/lexical issues.`

export const FLUENCY_COHERENCE_RUBRIC = `Fluency & Coherence (FC):
- Band 8-9: Effortless sustained flow; rare hesitation is mostly content-related; coherent progression and natural discourse markers across a developed turn.
- Band 7: Speaks smoothly without noticeable effort (typical uninterrupted runs of 7+ words, rare long pauses >= 1s); occasional mid-sentence language search does not break coherence; flexible connectives.
- Band 6: Keeps going at length but with noticeable hesitation, repetition, or self-correction (typical runs of 5-7 words); connectives used but not always smoothly.
- Band 5: Slow or choppy flow (short runs under 5 words or frequent long pauses); relies on repetition/self-correction; simple speech flows better than complex ideas.
- Band 1-4: Frequent long pauses, minimal linking, or very little communicable speech.`

export const PRONUNCIATION_RUBRIC = `Pronunciation (PR):
- Band 8-9: Wide range of pronunciation features (stress, rhythm, intonation, chunking) sustained naturally with minimal accent impact; effortless intelligibility.
- Band 7: Easy to understand throughout; natural stress-timed rhythm (vowel rhythm index ~45-65) and clear pitch variation; only occasional minor slips or slight accent influence.
- Band 6: Generally intelligible, but noticeable accent features, occasional dropped endings (/t, d, s, z/) or unclear content words, moderate intonation range.
- Band 5: Frequent mispronunciations, dropped endings, wrong word stress, or flat rhythm (vowel rhythm index < 35) causing occasional listener strain.
- Band 1-4: Severe intelligibility breakdown across most of the utterance.`

export const LEXICAL_RUBRIC = `Lexical Resource (LR):
- Band 8-9: Wide, precise, flexible vocabulary with natural idiomatic expressions, collocations, and effective paraphrasing.
- Band 7: Flexible topic vocabulary with some less common/idiomatic items and good paraphrasing despite occasional imprecision.
- Band 6: Adequate vocabulary to discuss topics at length with clear meaning despite noticeable word-choice or collocation slips.
- Band 5: Basic vocabulary with limited flexibility, repetition, or weak paraphrasing.
- Band 1-4: Very narrow/isolated vocabulary or too brief (<12 words) to evidence range.`

export const GRAMMAR_RUBRIC = `Grammatical Range & Accuracy (GRA):
- Band 8-9: Wide, flexible range of complex structures; vast majority of clauses error-free with only rare native-like slips.
- Band 7: Mix of simple and complex structures with frequent error-free clauses; minor errors persist without obscuring meaning.
- Band 6: Mix of simple and complex attempts with limited flexibility; errors occur regularly in complex clauses but rarely impede understanding.
- Band 5: Basic structures fairly controlled, but complex attempts are rare or frequently inaccurate.
- Band 1-4: Mostly short basic clauses with frequent errors, or too brief (<12 words) to evidence range.`
