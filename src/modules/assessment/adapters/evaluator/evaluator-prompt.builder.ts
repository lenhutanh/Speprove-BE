import { singleton } from 'tsyringe'
import type { EvaluateInput } from './llm-evaluator.service'
import {
  FLUENCY_COHERENCE_RUBRIC,
  GRAMMAR_RUBRIC,
  LEXICAL_RUBRIC,
  PART_GUIDANCE,
  PRONUNCIATION_RUBRIC,
  TRANSCRIPT_SCORING_GUIDANCE
} from './rubric.constants'

const formatNumber = (value: number | null | undefined, suffix = ''): string =>
  typeof value === 'number' && Number.isFinite(value) ? `${value}${suffix}` : 'n/a'

@singleton()
export class EvaluatorPromptBuilder {
  public build(input: EvaluateInput): string {
    const mode = input.mode ?? 'text-only'
    const isAudioNative = mode === 'audio-native'
    const metrics = input.speechAnalysis.fluencyMetrics ?? {}
    const features = input.features
    const temporal = features?.fluency
    const prosody = features?.prosody
    const audio = features?.audio
    const pron = input.spontaneousPronunciation

    const speechRate = temporal?.speechRateWpm ?? metrics.speechRate ?? 0
    const articulationRate = temporal?.articulationRateWpm ?? metrics.articulationRate
    const pauseRatio = temporal?.pauseRatio ?? metrics.pauseRatio ?? 0
    const meanLengthOfRun = temporal?.meanLengthOfRunWords ?? metrics.meanLengthOfRun ?? 0
    const longPauseCount = temporal?.longPauseCount ?? metrics.longPauseCount ?? 0
    const duration = temporal?.speechDurationSec ?? metrics.speechDuration ?? 0
    const wordCount = temporal?.wordCount ?? metrics.wordCount ?? 0

    const fluencyLines = [
      `- Speech Rate: ${speechRate} words/min`,
      ...(articulationRate != null ? [`- Articulation Rate: ${articulationRate} words/min`] : []),
      ...(temporal?.syllableArticulationRate != null
        ? [`- Syllable Articulation Rate: ${temporal.syllableArticulationRate} syl/s`]
        : []),
      `- Pause Ratio: ${Math.round(pauseRatio * 100)}%`,
      ...(temporal?.pauseRatePerMin != null ? [`- Pause Rate: ${temporal.pauseRatePerMin} pauses/min`] : []),
      `- Average Uninterrupted Run: ${meanLengthOfRun} words`,
      `- Long Pauses (>=1s): ${longPauseCount}`,
      `- Duration: ${duration} seconds`,
      `- Word Count: ${wordCount}`
    ]

    const pronunciationLines: string[] = []
    if (prosody || audio) {
      pronunciationLines.push(
        `- Pitch Variation: ${formatNumber(prosody?.f0SdSemitones, ' semitones')} (range ${formatNumber(prosody?.f0RangeSemitones, ' st')})`,
        `- Intensity Variation: ${formatNumber(prosody?.intensitySdDb, ' dB')}`,
        `- Signal-to-Noise Ratio: ${formatNumber(audio?.snrDb, ' dB')}`
      )
    }

    if (pron?.npviVowel != null) {
      pronunciationLines.push(`- Vowel Stress Rhythm: ${pron.npviVowel} (stress-timed English typically ~45-65)`)
    }
    if (pron?.contentWordsAccuracy != null) {
      pronunciationLines.push(`- Baseline Content-Word Acoustic Accuracy: ${pron.contentWordsAccuracy}/100`)
    }
    if (features?.qualityFlags?.length) {
      pronunciationLines.push(`- Audio/ASR Quality Flags: ${features.qualityFlags.join(', ')}`)
    }

    const audioRules = isAudioNative
      ? `
Audio-native spontaneous speech & pronunciation verification rules:
- Listen directly to the original audio as your primary acoustic truth (Whisper transcript may contain minor transcription slips or mishear mispronounced words).
- Natural connected speech, linking, elision, weak forms ("to"->/tə/, "and"->/ən/, "it's"->/ɪs/), and proper nouns (e.g. local names/places) are normal spoken English and MUST NEVER be marked as errors.
- Verify EVERY item in suspectWordsToListen by ear and return ONE entry per item in verifiedPronunciationErrors with its exact wordIndex and word (never skip an item). Reject ("rejected_clear_or_linked" or "rejected_asr_or_proper_noun") when the word genuinely sounds clear, naturally linked/reduced in connected speech (e.g. "street food", "around or"), or is a proper noun. Confirm ("confirmed") whenever you clearly hear a real pronunciation error: dropped ending consonant or plural/-ed ending (e.g. "worked"->"work", "books"->"book"), consonant/vowel distortion, wrong word stress, or mumbling. Never invent distortions you do not hear.
- If the learner clearly intended one English word (e.g. "double") but mispronounced it so Whisper transcribed a different word (e.g. "debit"), confirm it as a pronunciation error with "word" set to the exact transcribed word from Clean Transcript ("debit") and "targetSuggestion" set to the intended word and IPA ("double /ˈdʌb.əl/"), and DO NOT also flag that misheard word as a lexical issue.
- Score pronunciation band (1-9), three delivery scores (0-100: accuracy, fluency, prosody), verifiedPronunciationErrors (one entry for every item in suspectWordsToListen), and up to 3 additionalAudibleErrors ("word" MUST be copied verbatim from Clean Transcript) if you hear unmistakable errors or misheard words not in suspectWordsToListen.
- Strict separation between Fluency and Pronunciation feedback:
  * Fluency strengths/limitations cover ONLY speaking speed, pauses/hesitations, self-correction, and idea flow/linking.
  * Pronunciation strengths/limitations cover ONLY individual sounds, word endings, word stress, and pitch/intonation variation. NEVER repeat pause or hesitation comments inside Pronunciation.
- Independent & realistic IELTS band calibration: grade each criterion independently from its own evidence (do not force all four bands to be identical when one skill is weaker). Apply official IELTS strictness: Band 7 requires genuinely natural, unscripted delivery, less common/idiomatic vocabulary, varied error-free complex structures, and consistently clear pronunciation with natural intonation — everyday B1/B2 vocabulary, noticeable dropped endings, flat/rehearsed rhythm, or basic grammar slips belong in Band 5-6, not Band 7.
- Off-topic & non-English handling: if the audio is mainly in a non-English language or unintelligible gibberish, cap all criteria at Band 1-2 and explain clearly in Vietnamese; if the answer is completely off-topic from the question, state it in Fluency & Coherence limitations and cap Fluency & Coherence at Band 4-5.`
      : `
Scope rule (text-only fallback):
- Do not return a pronunciation object or delivery scores; backend scores pronunciation separately.`

    const outputSchema = isAudioNative
      ? `{
  "scores": { "accuracy": 0-100, "fluency": 0-100, "prosody": 0-100 },
  "fluency": { "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"] },
  "pronunciation": { "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"] },
  "lexical": {
    "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"],
    "issues": [{ "spanText": "exact substring from clean transcript", "suggestion": "better phrase", "reason": "Vietnamese", "severity": "minor|major" }]
  },
  "grammar": {
    "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"],
    "issues": [{ "spanText": "exact substring from clean transcript", "suggestion": "corrected phrase", "reason": "Vietnamese", "severity": "minor|major" }]
  },
  "verifiedPronunciationErrors": [
    {
      "wordIndex": 0, "word": "exact word from suspectWordsToListen",
      "status": "confirmed | rejected_clear_or_linked | rejected_asr_or_proper_noun",
      "errorCategory": "ending_sound_omission | phone_substitution | slurring_mumbling | word_stress | vowel_distortion | none",
      "expectedIpa": "string", "targetSuggestion": "optional intended word + IPA when ASR misheard another word",
      "heardDetail": "what you actually heard", "reasonVi": "concise natural Vietnamese explanation + quick tip"
    }
  ],
  "additionalAudibleErrors": [
    { "word": "exact single word from Clean Transcript", "errorCategory": "ending_sound_omission | phone_substitution | slurring_mumbling | word_stress | vowel_distortion", "targetSuggestion": "optional intended word + IPA", "heardDetail": "string", "reasonVi": "concise Vietnamese explanation" }
  ]
}`
      : `{
  "fluency": { "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"] },
  "lexical": {
    "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"],
    "issues": [{ "spanText": "exact substring from clean transcript", "suggestion": "better phrase", "reason": "Vietnamese", "severity": "minor|major" }]
  },
  "grammar": {
    "band": 1-9, "confidence": 0-1, "strengths": ["0-3"], "limitations": ["0-3"],
    "issues": [{ "spanText": "exact substring from clean transcript", "suggestion": "corrected phrase", "reason": "Vietnamese", "severity": "minor|major" }]
  }
}`

    const pronunciationMetricsSection =
      pronunciationLines.length > 0 ? `\nPronunciation & Prosody Metrics:\n${pronunciationLines.join('\n')}\n` : ''

    const suspectSection =
      isAudioNative && pron
        ? `\nsuspectWordsToListen (verify EVERY item by ear; return one entry per item):\n${JSON.stringify(pron.suspectWords)}\n`
        : ''

    const pauseSection = input.pauseAnnotatedTranscript
      ? `\nPause-annotated transcript (context for Fluency hesitation only; NEVER copy [pause ...] markers into spanText):\n${input.pauseAnnotatedTranscript}\n`
      : ''

    return `You are an experienced IELTS Speaking examiner and coach. Evaluate this single spoken turn strictly from the evidence below and return ONE valid JSON object (no markdown fences, no extra text).

${TRANSCRIPT_SCORING_GUIDANCE}

Rubric anchors (integer bands 1-9 per criterion; backend computes overall):
${FLUENCY_COHERENCE_RUBRIC}
${isAudioNative ? `\n${PRONUNCIATION_RUBRIC}\n` : ''}
${LEXICAL_RUBRIC}

${GRAMMAR_RUBRIC}
${audioRules}

Calibration & coaching feedback rules:
- Accuracy vs Range: very brief or basic responses (<12 words) lack range evidence and cap Lexical/Grammar at Band 3-4 even with zero errors. Conversely, a developed response with strong range can score Band 7-8 despite 2-3 minor slips.
- Do not contradict yourself within a criterion (never praise smooth pacing and also criticize hesitation). If a criterion band is <= 5, strengths MUST be [].
- Keep issues focused (max 4 lexical, max 4 grammar, default []). Only flag clearly wrong or noticeably unnatural spoken phrasing. spanText MUST be copied verbatim from the Clean Transcript below; severity MUST be literally "minor" or "major".
- NO DUPLICATION between issues and limitations: issues fix specific local spans; limitations MUST NEVER repeat, paraphrase, or re-explain any specific phrase or error already listed in issues. Limitations only cover overall range/variety gaps, word repetition, or systemic habits with a brief concrete upgrade idea. Return [] when no general limitation exists.
- Natural Vietnamese tutor voice: every strength, limitation, and reason must be written in plain, natural Vietnamese citing concrete learner words/phrases — ban generic boilerplate like "Cần thêm từ vựng nâng cao" or "Đôi chỗ còn ảnh hưởng âm địa phương". NEVER mention internal metric acronyms or English metalanguage (nPVI, MLR, F0, SNR, GOP, WPM, ASR, L1, pitch variation, ending sounds) in Vietnamese feedback; only quote exact learner words/phrases and /IPA/.

Examples (good vs bad):
- Bad limitation: "Cần thêm cấu trúc từ vựng nâng cao hơn để đạt điểm cao hơn."
- Good limitation: "Lặp lại từ 'hobby' ba lần trong đoạn trả lời — có thể đổi sang 'pastime' hoặc 'leisure activity'."
- Good strength: "Dùng tự nhiên các cụm 'close-knit community' và 'wind down after work' đúng ngữ cảnh miêu tả đời sống thường ngày."
- Good grammar limitation (non-duplicating): "Bài nói chủ yếu dùng câu đơn nối bằng 'and'; nên thêm mệnh đề quan hệ (which/where) để mở rộng độ đa dạng cấu trúc."
- Good pronunciation verification: { "wordIndex": 4, "word": "worked", "status": "confirmed", "errorCategory": "ending_sound_omission", "expectedIpa": "wɜːkt", "heardDetail": "work", "reasonVi": "Thiếu âm cuối /t/ của thì quá khứ nên nghe giống 'work' — bật nhẹ đầu lưỡi ở cuối từ." }

Output JSON schema:
${outputSchema}

--------------------------------------------------
EVALUATION DATA:

Part guidance:
${PART_GUIDANCE[input.part] ?? PART_GUIDANCE[1]}

Question / cue card:
${input.question}

Fluency & Coherence Metrics:
${fluencyLines.join('\n')}
${pronunciationMetricsSection}${suspectSection}${pauseSection}
Clean Transcript (single source of truth for verbatim spanText and word):
${input.transcript}`
  }
}
