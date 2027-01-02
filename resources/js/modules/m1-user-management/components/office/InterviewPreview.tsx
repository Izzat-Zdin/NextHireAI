import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/shadcn/button"
import { FlowBar, PageHeading } from "@/modules/m3-mock-interview/components/room/RoomParts"
import { VideoStage } from "@/modules/m3-mock-interview/components/room/VideoStage"
import { getInterviewStrings } from "@/modules/m3-mock-interview/i18n/interviewStrings"
import { coachStep } from "@/modules/m3-mock-interview/services/answerCoach"
import { personaInfo } from "@/modules/m3-mock-interview/services/personas"

const SAMPLE_ANSWER =
  "I am a final year software engineering student. For my final year project, our team needed a faster way to check student attendance. I built a web app with Laravel and React.".split(
    " ",
  )
/** The interviewer speaks this long before the sample answer starts. */
const ASK_SECONDS = 3.2
const WORDS_PER_SECOND = 2.4
const nothing = () => {}

/** A made-up voice that is never played aloud: it only moves the real voice meter. */
function startSampleVoice() {
  try {
    const context = new AudioContext()
    const tone = context.createOscillator()
    const volume = context.createGain()
    const output = context.createMediaStreamDestination()
    tone.frequency.value = 180
    volume.gain.value = 0
    tone.connect(volume).connect(output)
    tone.start()
    const timer = window.setInterval(() => {
      volume.gain.setTargetAtTime(Math.random() < 0.2 ? 0.01 : 0.06 + Math.random() * 0.22, context.currentTime, 0.04)
    }, 110)
    return {
      stream: output.stream,
      stop: () => {
        window.clearInterval(timer)
        void context.close().catch(nothing)
      },
    }
  } catch {
    return null
  }
}

/** The real interview room (Module 3) playing a sample answer. No microphone, no camera, nothing saved. */
export function InterviewPreview() {
  const s = getInterviewStrings("en-US")
  const persona = personaInfo("friendly")
  const [time, setTime] = useState(0)
  const voice = useRef<ReturnType<typeof startSampleVoice>>(null)
  const getVoiceStream = useCallback(() => voice.current?.stream ?? null, [])

  useEffect(() => {
    const started = performance.now()
    const timer = window.setInterval(() => setTime((performance.now() - started) / 1000), 90)
    voice.current = startSampleVoice()
    return () => {
      window.clearInterval(timer)
      voice.current?.stop()
      voice.current = null
    }
  }, [])

  const asking = time < ASK_SECONDS
  const seconds = Math.max(0, Math.floor(time - ASK_SECONDS))
  const spoken = SAMPLE_ANSWER.slice(0, Math.max(0, Math.floor((time - ASK_SECONDS - 1) * WORDS_PER_SECOND))).join(" ")

  return (
    <div className="interview-theme flex size-full flex-col justify-center gap-5 bg-background px-6">
      <PageHeading title={s.roomTitle("Software Engineer")} subtitle={s.roomSubtitle(s.typeName.hr, persona.name)}>
        <span className="text-sm font-medium text-muted-foreground tabular-nums">0:{String(Math.floor(time) % 60).padStart(2, "0")}</span>
        <Button type="button" variant="outline" className="min-h-10 border-destructive/40 text-destructive">
          {s.endInterview}
        </Button>
      </PageHeading>
      <FlowBar step="interview" s={s} compact />
      <VideoStage
        s={s}
        persona={persona.id}
        state={asking ? "speaking" : "listening"}
        mouthOpen={time < ASK_SECONDS - 0.4 ? Math.abs(Math.sin(time * 9) * Math.sin(time * 3.1)) : null}
        questionLabel={s.questionXofY(1, 3)}
        questionText="Tell me about yourself."
        guide={asking ? s.coachListen : s.coach[coachStep("hr", spoken, seconds)]}
        spoken={spoken}
        seconds={seconds}
        asking={asking}
        recording={!asking}
        paused={false}
        getVoiceStream={getVoiceStream}
        setVideoElement={nothing}
        cameraOn={false}
        onCameraToggle={nothing}
        onMicToggle={nothing}
        onRepeat={nothing}
        onAnswerNow={nothing}
        onEnd={nothing}
      />
    </div>
  )
}
