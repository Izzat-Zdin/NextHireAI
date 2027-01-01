import { useCallback, useEffect, useRef, useState } from "react"
import { CornerDownRight } from "lucide-react"
import type { AnswerRecord, FacialMetrics, QuestionItem, SetupConfig, SpeechMetrics } from "../../types"
import { getInterviewStrings } from "../../i18n/interviewStrings"
import { personaInfo } from "../../services/personas"
import { addHeardFillers, analyzeTranscript, combineMetrics, mergeVocalFillers } from "../../services/speechAnalysis"
import { pickFollowUp, withFollowUp } from "../../services/followUp"
import { FOCUS } from "../../services/focus"
import { coachStep } from "../../services/answerCoach"
import { evaluateAnswerLocally } from "../../services/evaluation"
import { SKIPPED_ANSWER_TEXT } from "../../services/answerStatus"
import { useInterviewerVoice } from "../../hooks/useInterviewerVoice"
import { useLiveSpeech } from "../../hooks/useLiveSpeech"
import { useMediaPreview } from "../../hooks/useMediaPreview"
import { useAnswerRecorder } from "../../hooks/useAnswerRecorder"
import { useFaceTracking } from "../../hooks/useFaceTracking"
import type { AvatarState } from "../avatar/InterviewerAvatar"
import { ExitDialog, FlowBar, PageHeading, formatClock } from "./RoomParts"
import { QuestionCard, VideoStage } from "./VideoStage"
import { AnswerCard, type AnswerMode, type UploadedFile } from "./AnswerCard"
import { QuestionPanel, QuestionProgress } from "./QuestionPanel"
import { Button } from "@/components/shadcn/button"
import { useImmersiveNav } from "@/components/nav-chrome"
import { cn } from "@/lib/utils"

/** Hosting body limit for the transcription request (the server checks the same 4 MB). */
const UPLOAD_LIMIT_BYTES = 4 * 1024 * 1024

/** The main answer, held while the candidate answers the interviewer's follow-up question. */
interface PendingFollowUp {
  question: string
  text: string
  metrics: SpeechMetrics
  facialMetrics: FacialMetrics | null
  seconds: number
  spoken: boolean
}

/** One answer ready to score and save: the main answer, plus the follow-up when there was one. */
interface AnswerParts {
  text: string
  metrics: SpeechMetrics
  facialMetrics: FacialMetrics | null
  seconds: number
  mediaKind: AnswerRecord["mediaKind"]
  mediaFileName: string | null
  followUp?: { question: string; answer: string } | null
}

interface InterviewRoomProps {
  config: SetupConfig
  questions: QuestionItem[]
  /** Camera preview was on in setup, so keep the self-view on. */
  startWithCamera: boolean
  /** Saves the session; the room shows the interviewer "thinking" until it resolves. */
  onFinishSession: (answers: Record<string, AnswerRecord>, finalScore: number, sessionSeconds: number) => Promise<void>
  onExit: () => void
  /** Test account only: show a suggested answer for each question. */
  suggestAnswers?: boolean
  /** Continuing a saved session: answers already given and the question to start on. */
  initialAnswers?: Record<string, AnswerRecord>
  initialIndex?: number
  /** Called after each answer is submitted, so it can be saved straight away. */
  onAnswerSubmitted?: (record: AnswerRecord) => void
  /** "Save and continue later": answers are already saved, the session is marked paused. */
  onSaveForLater?: () => void
  /** Returns a filler-aware transcript of a spoken answer's audio, when that service is configured. */
  transcribeFillers?: (audio: Blob, anyLanguage?: boolean) => Promise<string>
  /** Stream spoken answers live to Deepgram (falls back to the browser recogniser). */
  liveTranscription?: boolean
}

/**
 * The interview room. The candidate answers every question in a row:
 *   the interviewer reads the question → the candidate answers (speak, type or upload) → Next.
 * Each answer is scored and saved straight away, but scores stay hidden until the last question;
 * then the feedback page shows them all.
 */
export function InterviewRoom({
  config,
  questions,
  startWithCamera,
  onFinishSession,
  onExit,
  suggestAnswers = false,
  initialAnswers,
  initialIndex = 0,
  onAnswerSubmitted,
  onSaveForLater,
  transcribeFillers,
  liveTranscription = false,
}: InterviewRoomProps) {
  const s = getInterviewStrings(config.language)
  const isMalay = config.language === "ms-MY"
  const persona = personaInfo(config.persona)
  const total = questions.length

  // The nav gets out of the way while the room is open (the bottom bar on phones hides).
  useImmersiveNav()

  const voice = useInterviewerVoice(config.persona, config.language)
  const speech = useLiveSpeech(config.language, liveTranscription)
  const media = useMediaPreview()
  // Deepgram streaming already keeps "um"/"uh", so the extra recording is only needed for the browser recogniser.
  const recorder = useAnswerRecorder(Boolean(transcribeFillers) && speech.engine !== "deepgram")

  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), questions.length - 1))
  const [asking, setAsking] = useState(true)
  const [mode, setMode] = useState<AnswerMode>(speech.supported ? "speak" : "type")
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>(initialAnswers ?? {})
  const [attempts, setAttempts] = useState(1)
  const [seconds, setSeconds] = useState(0)
  const [paused, setPaused] = useState(false)
  const [upload, setUpload] = useState<UploadedFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [showExit, setShowExit] = useState(false)
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [followUp, setFollowUp] = useState<PendingFollowUp | null>(null)

  const question = questions[index]
  const isLast = index === total - 1
  const busyRef = useRef(false)
  const modeRef = useRef(mode)
  modeRef.current = mode

  // Test account only: suggested answer for the question on screen (module loaded on demand).
  const [suggestion, setSuggestion] = useState<string | null>(null)
  useEffect(() => {
    if (!suggestAnswers) return
    let alive = true
    setSuggestion(null)
    import("../../services/suggestedAnswers")
      .then(({ getSuggestedAnswer }) => {
        if (alive) setSuggestion(getSuggestedAnswer({ text: question.text, type: question.type, role: question.role, language: config.language }))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [suggestAnswers, question.text, question.type, question.role, config.language])

  // ---------------------------------------------------------------- timers
  useEffect(() => {
    const id = window.setInterval(() => setSessionSeconds((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [])

  const recording = !asking && mode === "speak" && speech.listening && !paused
  // Eye contact and expression from the self-view, counted only while the answer is being recorded.
  const face = useFaceTracking(media.getVideoElement, media.cameraOn && mode === "speak", recording)
  useEffect(() => {
    if (!recording) return
    const id = window.setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [recording])

  // ---------------------------------------------------------------- camera and leaving
  useEffect(() => {
    if (startWithCamera && mode === "speak") void media.setCameraOn(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [])

  useEffect(() => () => {
    if (upload) URL.revokeObjectURL(upload.url)
  }, [upload])

  const liveStream = speech.getStream
  const recorderStream = recorder.getStream
  const getVoiceStream = useCallback(() => liveStream() ?? recorderStream(), [liveStream, recorderStream])

  // ---------------------------------------------------------------- recording helpers
  const startRecording = useCallback(() => {
    void speech.start()
    void recorder.start()
  }, [speech, recorder])

  /** Clears the answer box. keepFace keeps the eye-contact samples, so a follow-up counts with its main answer. */
  const resetAnswer = useCallback((keepFace = false) => {
    speech.abort()
    recorder.abort()
    speech.reset("")
    if (!keepFace) face.reset()
    setSeconds(0)
    setPaused(false)
    setUpload(null)
    setError(null)
  }, [speech, recorder, face])

  // ---------------------------------------------------------------- asking a question
  /** Reads the question aloud (mic off), then opens the answer: recording starts by itself in Speak mode. */
  const askToken = useRef(0)
  const ask = useCallback(
    (text: string) => {
      const token = ++askToken.current
      speech.abort()
      recorder.abort()
      setAsking(true)
      void voice.speak(text).then(() => {
        if (token !== askToken.current) return
        setAsking(false)
        if (modeRef.current === "speak") startRecording()
      })
    },
    [speech, recorder, voice, startRecording],
  )

  // Prepare the interviewer's audio for this and the coming questions, so each plays without a wait.
  const { prepare } = voice
  useEffect(() => {
    prepare(questions.slice(index).map((q) => q.text))
  }, [prepare, questions, index])

  const askedFor = useRef<number | null>(null)
  useEffect(() => {
    if (askedFor.current === index) return
    askedFor.current = index
    ask(question.text)
  }, [index, question.text, ask])

  /** Skip the rest of the reading and start answering. Cancelling the voice resolves `speak`, which opens the answer. */
  const answerNow = () => voice.cancel()

  // A blocked mic will not unblock by itself: switch to Type once, and say why there.
  const [micBlocked, setMicBlocked] = useState(false)
  useEffect(() => {
    if (speech.error !== "not-allowed" || mode !== "speak" || micBlocked) return
    setMicBlocked(true)
    changeMode("type")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech.error, mode, micBlocked])

  const repeatQuestion = () => {
    if (modeRef.current === "speak") resetAnswer(Boolean(followUp))
    ask(followUp?.question ?? question.text)
  }

  // ---------------------------------------------------------------- answer actions
  const changeMode = (next: AnswerMode) => {
    if (next === mode) return
    if (mode === "speak") {
      speech.stop()
      recorder.abort()
      setPaused(false)
      void media.setCameraOn(false)
    }
    setMode(next)
    setError(null)
    if (next === "speak" && !asking && speech.supported) startRecording()
  }

  const togglePause = () => {
    if (asking || mode !== "speak") return
    if (paused) {
      setPaused(false)
      void speech.start()
      recorder.resume()
    } else {
      setPaused(true)
      speech.stop()
      recorder.pause()
    }
  }

  const reRecord = () => {
    setAttempts((n) => n + 1)
    resetAnswer()
    if (mode === "speak") startRecording()
  }

  const finish = async (finalAnswers: Record<string, AnswerRecord>) => {
    voice.cancel()
    speech.abort()
    recorder.abort()
    media.stopMic()
    void media.setCameraOn(false)
    const scores = Object.values(finalAnswers)
      .map((a) => a.evaluation?.overallScore)
      .filter((n): n is number => typeof n === "number")
    const average = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0
    setSaving(true)
    try {
      await onFinishSession(finalAnswers, average, sessionSeconds)
    } finally {
      setSaving(false)
    }
  }

  /** Scores the answer, saves it, then moves to the next question (or to the feedback after the last one). */
  const next = async () => {
    if (busyRef.current || scoring) return
    const spoken = mode === "speak"
    // Include the phrase still being heard, so the last words are never lost.
    let text = (spoken ? `${speech.transcript} ${speech.interim}` : speech.transcript).replace(/\s+/g, " ").trim()
    if (mode === "upload") {
      // Uploaded files are transcribed on the server (same service as the filler count), then scored like typed text.
      if (!upload) return setError(s.uploadFirst)
      if (upload.size > UPLOAD_LIMIT_BYTES) return setError(s.uploadTooLarge)
      if (!transcribeFillers) return setError(s.uploadUnavailable)
      busyRef.current = true
      setError(null)
      setScoring(true)
      try {
        text = (await transcribeFillers(upload.file, true)).replace(/\s+/g, " ").trim()
      } catch {
        text = ""
        setError(s.uploadFailed)
      } finally {
        setScoring(false)
      }
      if (!text) {
        setError((e) => e ?? s.uploadNoSpeech)
        busyRef.current = false
        return
      }
    }
    if (!text) {
      setError(s.emptyNext)
      return
    }
    busyRef.current = true
    voice.cancel()
    let audio: Blob | null = null
    // Read before abort(): "um" / "uh" the browser showed while listening but left out of the final words.
    const heard = spoken ? speech.heardFillersNow(speech.interim) : {}
    const facialMetrics = spoken ? face.snapshot() : null
    if (spoken) {
      speech.abort()
      audio = await recorder.stop().catch(() => null)
    }
    let metrics = analyzeTranscript(text, spoken ? Math.max(seconds, 1) : null, spoken ? speech.longPauses : null)
    if (spoken) metrics = addHeardFillers(metrics, heard, text)
    // Optional: count "um"/"uh" sounds the browser transcript left out. Any failure keeps the browser count.
    if (audio && transcribeFillers && speech.engine !== "deepgram") {
      setScoring(true)
      try {
        metrics = mergeVocalFillers(metrics, text, await transcribeFillers(audio), heard)
      } catch {
        /* service unavailable: score with the browser transcript only */
      } finally {
        setScoring(false)
      }
    }
    const facial = facialMetrics ?? followUp?.facialMetrics ?? null

    // Encik Faiz and Ms. Mei Ling may ask one follow-up on the biggest gap (not for uploaded files).
    if (!followUp && mode !== "upload") {
      const followUpQuestion = pickFollowUp({ persona: config.persona, type: question.type, answer: text, isMalay })
      if (followUpQuestion) {
        setFollowUp({ question: followUpQuestion, text, metrics, facialMetrics: facial, seconds: spoken ? seconds : 0, spoken })
        resetAnswer(true)
        ask(followUpQuestion)
        busyRef.current = false
        return
      }
    }

    const parts: AnswerParts = followUp
      ? {
          text: withFollowUp(followUp.text, followUp.question, text),
          metrics: combineMetrics(followUp.metrics, metrics),
          facialMetrics: facial,
          seconds: followUp.seconds + (spoken ? seconds : 0),
          mediaKind: followUp.spoken || spoken ? "audio" : null,
          mediaFileName: null,
          followUp: { question: followUp.question, answer: text },
        }
      : {
          text,
          metrics,
          facialMetrics: facial,
          seconds: spoken ? seconds : 0,
          mediaKind: spoken ? "audio" : mode === "upload" && upload ? (upload.isVideo ? "video" : "audio") : null,
          mediaFileName: mode === "upload" ? (upload?.name ?? null) : null,
        }
    await submit(parts)
  }

  /** Scores one answer the same way the server will. */
  const buildRecord = (parts: AnswerParts): AnswerRecord => ({
    questionId: question.id,
    questionNumber: question.number,
    questionText: question.text,
    answerText: parts.text,
    durationSeconds: parts.seconds,
    audioBlobUrl: null,
    mediaFileName: parts.mediaFileName,
    mediaKind: parts.mediaKind,
    attempts,
    evaluation: evaluateAnswerLocally({
      question: question.text,
      answer: parts.text,
      type: question.type,
      role: question.role,
      speechMetrics: parts.metrics,
      facialMetrics: parts.facialMetrics,
      isMalay,
    }),
    followUpQuestion: parts.followUp?.question ?? null,
    followUpAnswer: parts.followUp?.answer ?? null,
  })

  /** The main answer alone, for when a follow-up is skipped or the interview stops during one. */
  const mainOnly = (pending: PendingFollowUp): AnswerParts => ({
    text: pending.text,
    metrics: pending.metrics,
    facialMetrics: pending.facialMetrics,
    seconds: pending.seconds,
    mediaKind: pending.spoken ? "audio" : null,
    mediaFileName: null,
  })

  /** Keeps and saves the answer, then moves to the next question (or to the feedback after the last one). */
  const submit = async (parts: AnswerParts) => {
    const record = buildRecord(parts)
    const updated = { ...answers, [question.id]: record }
    setAnswers(updated)
    setFollowUp(null)
    onAnswerSubmitted?.(record)

    if (isLast) {
      await finish(updated)
      return
    }
    resetAnswer()
    setAttempts(1)
    setIndex((i) => i + 1)
    busyRef.current = false
  }

  /** Skips the follow-up: the main answer is scored and saved on its own. */
  const skipFollowUp = async () => {
    if (!followUp || busyRef.current || scoring) return
    busyRef.current = true
    askToken.current++
    voice.cancel()
    speech.abort()
    recorder.abort()
    await submit(mainOnly(followUp))
  }

  /** A main answer given before an unanswered follow-up still counts when the interview stops. */
  const keepPendingAnswer = (current: Record<string, AnswerRecord>) => {
    if (!followUp) return current
    const record = buildRecord(mainOnly(followUp))
    onAnswerSubmitted?.(record)
    setFollowUp(null)
    return { ...current, [question.id]: record }
  }

  // ---------------------------------------------------------------- end early
  const answeredCount = Object.keys(answers).length
  const finishEarly = () => {
    if (busyRef.current) return
    busyRef.current = true
    setShowExit(false)
    const finalAnswers = keepPendingAnswer({ ...answers })
    for (const q of questions) {
      if (finalAnswers[q.id]) continue
      finalAnswers[q.id] = {
        questionId: q.id,
        questionNumber: q.number,
        questionText: q.text,
        answerText: SKIPPED_ANSWER_TEXT,
        durationSeconds: 0,
        evaluation: null,
      }
    }
    void finish(finalAnswers)
  }

  const stopEverything = () => {
    askToken.current++
    voice.cancel()
    speech.abort()
    recorder.abort()
  }

  const discard = () => {
    setShowExit(false)
    stopEverything()
    onExit()
  }

  const saveForLater = () => {
    if (busyRef.current || !onSaveForLater) return
    busyRef.current = true
    setShowExit(false)
    stopEverything()
    media.stopMic()
    setAnswers(keepPendingAnswer(answers))
    onSaveForLater()
  }

  // ---------------------------------------------------------------- render
  const avatarState: AvatarState = saving || scoring ? "thinking" : voice.speaking ? "speaking" : !asking && mode === "speak" ? "listening" : "idle"
  const roleTitle = config.role.trim() ? s.roomTitle(config.role.trim()) : s.generalRole
  const questionLabel = followUp ? `${s.questionXofY(index + 1, total)} · ${s.followUpTag}` : s.questionXofY(index + 1, total)
  const questionText = followUp?.question ?? question.text
  const tip = followUp ? null : config.focus ? FOCUS[config.focus].tip[isMalay ? "ms" : "en"] : question.type !== "technical" ? s.starTip : null
  const guide = asking ? s.coachListen : paused ? s.coachPaused : s.coach[coachStep(followUp ? "technical" : question.type, speech.transcript, seconds)]
  const panelProps = { s, questions, answers, index, seconds, recording }

  return (
    <div className="interview-theme flex w-full min-w-0 flex-col gap-4 sm:gap-5" lang={isMalay ? "ms" : "en"}>
      <PageHeading
        title={roleTitle}
        subtitle={`${s.roomSubtitle(s.typeName[config.type], persona.name)}${mode === "speak" ? "" : ` · ${s.cameraOffMode(s.methods[mode].label)}`}`}
      >
        {/* Pause sits on the camera, next to the other call buttons */}
        <span className="flex min-h-9 items-center gap-2 px-1 text-sm font-medium text-muted-foreground tabular-nums">
          <span aria-hidden="true" className={cn("size-2 rounded-full", recording ? "bg-[#b42318] dark:bg-[#ff8a7a]" : "bg-muted-foreground/60")} />
          <span className="sr-only">{recording ? s.recording : s.session} </span>
          {formatClock(sessionSeconds)}
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-10 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setShowExit(true)}
          disabled={saving}
        >
          {s.endInterview}
        </Button>
      </PageHeading>

      <FlowBar step="interview" s={s} compact />

      {/* Desktop: video and question list on the left, the answer box on the right. Phone: video, then answer. */}
      <div className="grid min-w-0 items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:col-start-1 lg:row-start-1">
          <div className="lg:hidden">
            <QuestionProgress {...panelProps} />
          </div>

          {mode === "speak" ? (
            <VideoStage
              s={s}
              persona={config.persona}
              state={avatarState}
              mouthOpen={voice.mouthOpen}
              questionLabel={questionLabel}
              questionText={questionText}
              tip={config.focus ? tip : null}
              guide={guide}
              spoken={`${speech.transcript} ${speech.interim}`}
              seconds={seconds}
              asking={asking}
              recording={recording}
              paused={paused}
              getVoiceStream={getVoiceStream}
              setVideoElement={media.setVideoElement}
              cameraOn={media.cameraOn}
              eyeContact={face.status === "ready" ? face.lookingNow : null}
              onCameraToggle={() => void media.setCameraOn(!media.cameraOn)}
              onMicToggle={togglePause}
              onRepeat={repeatQuestion}
              onAnswerNow={answerNow}
              onEnd={() => setShowExit(true)}
            />
          ) : (
            <QuestionCard s={s} persona={config.persona} state={avatarState} questionLabel={questionLabel} questionText={questionText} tip={tip} onRepeat={repeatQuestion} />
          )}

          {followUp && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/30 bg-[var(--iv-selected)] px-4 py-3">
              <CornerDownRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="min-w-0 flex-1 basis-56 text-sm" role="status">
                {s.followUpIntro(persona.name)}
              </p>
              <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => void skipFollowUp()} disabled={scoring || saving}>
                {s.skipFollowUp}
              </Button>
            </div>
          )}
        </div>

        <div
          className={cn(
            "min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1",
            // Speaking: ends level with "Your questions". Typing and uploading: as tall as its content.
            mode === "speak" ? "lg:self-stretch" : "lg:sticky lg:top-20",
          )}
        >
          <AnswerCard
            s={s}
            mode={mode}
            onModeChange={changeMode}
            interviewerName={persona.name}
            asking={asking && mode === "speak"}
            speechSupported={speech.supported}
            speechError={speech.error}
            listening={speech.listening}
            paused={paused}
            transcript={speech.transcript}
            interim={speech.interim}
            seconds={seconds}
            onPauseToggle={togglePause}
            onTextChange={(text) => {
              speech.setTranscript(text)
              if (error) setError(null)
            }}
            upload={upload}
            onUpload={(file) => setUpload({ name: file.name, url: URL.createObjectURL(file), isVideo: file.type.startsWith("video/"), size: file.size, file })}
            onRemoveUpload={() => setUpload(null)}
            error={error}
            busy={scoring || saving}
            isLast={isLast}
            onReRecord={reRecord}
            onNext={() => void next()}
            suggestion={suggestion}
            micBlockedNote={micBlocked}
            starGuide={question.type !== "technical" && !followUp}
          />
        </div>

        <div className={cn("min-w-0 max-lg:hidden lg:col-start-1 lg:row-start-2", mode === "speak" && "lg:self-stretch")}>
          <QuestionPanel {...panelProps} />
        </div>
      </div>

      <ExitDialog
        open={showExit}
        onOpenChange={setShowExit}
        answered={answeredCount}
        total={total}
        s={s}
        onFinish={finishEarly}
        onDiscard={discard}
        onSaveLater={onSaveForLater ? saveForLater : undefined}
      />
    </div>
  )
}
