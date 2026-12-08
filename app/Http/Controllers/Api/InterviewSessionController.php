<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AnswerAttempt;
use App\Models\AnswerEvaluation;
use App\Models\AudioAnalysis;
use App\Models\FacialAnalysis;
use App\Models\InterviewAnswer;
use App\Models\InterviewQuestion;
use App\Models\InterviewSession;
use App\Models\InterviewSessionSummary;
use App\Models\Report;
use App\Services\Interview\AnswerEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Module 3: AI Mock Interview Engine persistence.
 *
 * Questions are picked in the browser and the browser shows each score instantly, but the score that is
 * stored is always recomputed here (App\Services\Interview\AnswerEvaluator) from the saved answer text.
 * Each answer is saved as soon as it is submitted, so a closed tab or a paused session loses nothing.
 */
class InterviewSessionController extends Controller
{
    /** Longest answer or transcript accepted, in characters (about 10 minutes of speech). */
    public const MAX_ANSWER_CHARS = 5000;

    /** New sessions one user may start per hour. */
    public const MAX_SESSIONS_PER_HOUR = 20;

    /** An open session with no answers is cancelled after this many days. */
    public const STALE_DAYS = 7;

    private const DB_TYPE_TO_ENGINE = ['HR' => 'hr', 'Tech' => 'technical', 'Behaviour' => 'behavioral'];

    /** GET /api/interview/sessions?limit= : rows from the interview_session_summaries VIEW, newest first. */
    public function index(Request $request): JsonResponse
    {
        $limit = min(500, max(1, (int) $request->query('limit', 100)));

        // Tidy up: sessions left open for more than STALE_DAYS without a single answer are marked cancelled,
        // so the history page does not offer dozens of empty sessions to continue. Sessions with answers stay.
        InterviewSession::where('user_id', $request->user()->user_id)
            ->whereIn('status', ['Active', 'Pause'])
            ->where('created_at', '<', now()->subDays(self::STALE_DAYS))
            ->whereDoesntHave('answers')
            ->update(['status' => 'Cancel']);

        $rows =InterviewSessionSummary::where('user_id', $request->user()->user_id)
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();

        return response()->json($rows);
    }

    /** POST /api/interview/sessions : creates the session and its questions. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'role' => ['required', 'string', 'max:120'],
            'interview_type' => ['required', 'in:HR,Tech,Behaviour'],
            'language' => ['required', 'in:BI,Malay'],
            'persona' => ['required', 'in:neutral,friendly,strict'],
            'questions' => ['required', 'array', 'min:1', 'max:30'],
            'questions.*.question_no' => ['required', 'integer', 'min:1', 'max:30', 'distinct'],
            'questions.*.question_text' => ['required', 'string', 'max:1000'],
            'questions.*.question_type' => ['required', 'string', 'max:40'],
        ]);

        // Rate limit kept in the database, so it also holds on serverless hosting where the cache is per request.
        $recent = InterviewSession::where('user_id', $request->user()->user_id)
            ->where('created_at', '>=', now()->subHour())
            ->count();
        abort_if($recent >= self::MAX_SESSIONS_PER_HOUR, 429, 'You have started many interviews in the last hour. Please wait a while before starting another.');

        $result = DB::transaction(function () use ($data, $request) {
            $session = InterviewSession::create([
                'user_id' => $request->user()->user_id,
                'role' => $data['role'],
                'interview_type' => $data['interview_type'],
                'language' => $data['language'],
                'persona' => $data['persona'],
                'status' => 'Active',
            ]);

            $questions = [];
            foreach ($data['questions'] as $q) {
                $row = InterviewQuestion::create([
                    'session_id' => $session->session_id,
                    'question_no' => $q['question_no'],
                    'question_text' => $q['question_text'],
                    'question_type' => $q['question_type'],
                ]);
                $questions[] = ['question_id' => $row->question_id, 'question_no' => $row->question_no];
            }

            return ['session_id' => $session->session_id, 'questions' => $questions];
        });

        return response()->json($result, 201);
    }

    /** GET /api/interview/sessions/{session} : summary + questions + answers (with evaluation/audio) + report. */
    public function show(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('view', $session);

        $summary = InterviewSessionSummary::find($session->session_id);
        $questions = $session->questions()->get(['question_id', 'question_no', 'question_text']);
        $answers = $session->answers()->with(['evaluation', 'audioAnalysis'])->get();
        $report = $session->report()->first(['strengths_summary', 'weaknesses_summary', 'generated_at']);

        $items = $questions->map(function (InterviewQuestion $question) use ($answers) {
            // Latest answer wins if a question was ever answered more than once.
            $answer = $answers->where('question_id', $question->question_id)->last();
            $evaluation = $answer?->evaluation;
            $audio = $answer?->audioAnalysis;

            return [
                'questionNo' => $question->question_no,
                'question' => $question->question_text,
                'answer' => $answer?->answer_text,
                'evaluation' => $evaluation ? [
                    'overall_score' => $evaluation->overall_score,
                    'strengths' => $evaluation->strengths,
                    'weaknesses' => $evaluation->weaknesses,
                    'improvements' => $evaluation->improvements,
                    'ai_source' => $evaluation->ai_source,
                ] : null,
                'audio' => $audio ? [
                    'word_count' => $audio->word_count,
                    'speaking_rate' => $audio->speaking_rate,
                    'filler_total' => $audio->filler_total,
                ] : null,
            ];
        });

        return response()->json([
            'session' => $summary,
            'report' => $report,
            'items' => $items,
        ]);
    }

    /**
     * POST /api/interview/sessions/{session}/answers : saves one submitted answer straight away.
     * Answering the same question again replaces the earlier answer (and its attempt, score and metrics).
     */
    public function saveAnswer(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('update', $session);
        $item = $request->validate($this->answerRules(''));

        $saved = DB::transaction(function () use ($session, $item) {
            $locked = $this->lockOpenSession($session);
            $question = $locked->questions()->where('question_id', $item['question_id'])->first();
            abort_unless($question, 422, 'This question does not belong to the session.');

            return $this->writeAnswer($locked, $question, $item);
        });

        return response()->json($saved);
    }

    /**
     * POST /api/interview/sessions/{session}/resume : reopens a paused or interrupted session and returns
     * everything the interview room needs to continue from the first unanswered question.
     */
    public function resume(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('update', $session);
        abort_unless(in_array($session->status, ['Active', 'Pause'], true), 409, 'Only a paused or unfinished session can be continued.');

        if ($session->status === 'Pause') {
            $session->status = 'Active';
            $session->save();
        }

        $questions = $session->questions()->get(['question_id', 'question_no', 'question_text', 'question_type']);
        $answers = $session->answers()->with(['evaluation', 'audioAnalysis', 'facialAnalysis', 'attempts'])->get()
            ->groupBy('question_id')
            ->map(fn ($rows) => $rows->last())
            ->values()
            ->map(fn (InterviewAnswer $a) => [
                'question_id' => $a->question_id,
                'answer_text' => $a->answer_text,
                'answer_method' => $a->answer_method,
                'attempt_no' => $a->attempts->max('attempt_no') ?? 1,
                'overall_score' => $a->evaluation?->overall_score,
                'speaking_rate' => $a->audioAnalysis?->speaking_rate,
                'silence_count' => $a->audioAnalysis?->silence_count,
                'filler_total' => $a->audioAnalysis?->filler_total,
                'eye_contact_score' => $a->facialAnalysis?->eye_contact_score,
                'nervous_percent' => $a->facialAnalysis?->nervous_percent,
                'dominant_expression' => $a->facialAnalysis?->dominant_expression,
            ]);

        return response()->json([
            'session' => $session->only(['session_id', 'role', 'interview_type', 'language', 'persona', 'status']),
            'questions' => $questions,
            'answers' => $answers,
        ]);
    }

    /**
     * POST /api/interview/sessions/{session}/finish : saves any answers not saved yet (for example skipped
     * questions), writes the report from the stored scores, and marks the session as finished.
     */
    public function finish(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('update', $session);

        $data = $request->validate([
            'answers' => ['present', 'array', 'max:30'],
            ...$this->answerRules('answers.*.'),
        ]);

        DB::transaction(function () use ($data, $session) {
            $locked = $this->lockOpenSession($session);
            $questions = $locked->questions()->get()->keyBy('question_id');

            foreach ($data['answers'] as $item) {
                $question = $questions->get($item['question_id']);
                if (! $question) {
                    continue; // never attach an answer to a question of another session
                }
                $this->writeAnswer($locked, $question, $item);
            }

            // The report summarises the stored (server-computed) evaluations, never text sent by the browser.
            $evaluations = AnswerEvaluation::whereIn('answer_id', InterviewAnswer::where('session_id', $locked->session_id)->select('answer_id'))->get();
            Report::create([
                'session_id' => $locked->session_id,
                'strengths_summary' => $this->topLines($evaluations->pluck('strengths')),
                'weaknesses_summary' => $this->topLines($evaluations->pluck('weaknesses')),
                'pdf_path' => null,
            ]);

            $locked->status = 'Finish';
            $locked->save();
        });

        return response()->json(['ok' => true]);
    }

    /** POST /api/interview/sessions/{session}/cancel : Active or Pause → Cancel (user discarded the session). */
    public function cancel(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('update', $session);
        if (in_array($session->status, ['Active', 'Pause'], true)) {
            $session->status = 'Cancel';
            $session->save();
        }

        return response()->json(['ok' => true]);
    }

    /** POST /api/interview/sessions/{session}/pause : Active → Pause (user chose "Save and continue later"). */
    public function pause(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('update', $session);
        if ($session->status === 'Active') {
            $session->status = 'Pause';
            $session->save();
        }

        return response()->json(['ok' => true]);
    }

    /**
     * GET /api/interview/review : questions whose latest answer scored under 60, newest first, so the
     * setup page can offer them again. A question drops off once it is answered again with 60 or more.
     */
    public function review(Request $request): JsonResponse
    {
        $answers = InterviewAnswer::query()
            ->whereHas('session', fn ($q) => $q->where('user_id', $request->user()->user_id)->where('status', '!=', 'Cancel'))
            ->whereHas('evaluation')
            ->with(['evaluation', 'question', 'session'])
            ->orderByDesc('created_at')
            ->limit(400)
            ->get();

        $latest = [];
        foreach ($answers as $answer) {
            if (! $answer->question || ! $answer->session) {
                continue;
            }
            $key = $answer->session->language.'|'.mb_strtolower(trim($answer->question->question_text));
            // Newest first: the first answer seen for a question is its latest one.
            $latest[$key] ??= [
                'question_text' => $answer->question->question_text,
                'question_type' => $answer->question->question_type,
                'language' => $answer->session->language,
                'role' => $answer->session->role,
                'score' => (int) round((float) $answer->evaluation->overall_score),
                'answered_at' => $answer->created_at?->toIso8601String(),
            ];
        }

        $due = array_values(array_filter($latest, fn ($item) => $item['score'] < 60));

        return response()->json(array_slice($due, 0, 20));
    }

    /**
     * GET /api/interview/trends : per-skill averages for the user's latest finished sessions, oldest first.
     * Only the overall score is stored per answer, so the rubric scores (relevance, clarity, specificity,
     * technical) are recomputed from the stored answer text with the same scorer that saved it.
     */
    public function trends(Request $request): JsonResponse
    {
        $limit = min(30, max(2, (int) $request->query('limit', 12)));
        $sessions = InterviewSession::where('user_id', $request->user()->user_id)
            ->where('status', 'Finish')
            ->with(['questions', 'answers.evaluation', 'answers.audioAnalysis', 'answers.facialAnalysis', 'report'])
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();

        $points = [];
        foreach ($sessions->reverse() as $session) {
            $questions = $session->questions->keyBy('question_id');
            $scores = ['overall' => [], 'relevance' => [], 'clarity' => [], 'specificity' => [], 'technical' => [], 'wpm' => [], 'eye' => []];
            $words = 0;
            $fillers = 0;
            foreach ($session->answers as $answer) {
                $question = $questions->get($answer->question_id);
                $text = trim((string) $answer->answer_text);
                if (! $question || $text === '' || ! $answer->evaluation) {
                    continue;
                }
                $audio = $answer->audioAnalysis;
                $spoken = $answer->answer_method !== 'Text';
                $result = AnswerEvaluator::evaluate(
                    $question->question_text,
                    $text,
                    self::DB_TYPE_TO_ENGINE[$question->question_type] ?? (self::DB_TYPE_TO_ENGINE[$session->interview_type] ?? 'behavioral'),
                    $session->role === 'General' ? '' : $session->role,
                    $session->language === 'Malay',
                    $audio?->filler_total !== null ? (int) $audio?->filler_total : null,
                    $spoken && $audio?->speaking_rate ? (float) $audio->speaking_rate : null,
                );
                $scores['overall'][] = (float) $answer->evaluation->overall_score;
                $scores['relevance'][] = $result['scores']['relevance'];
                $scores['clarity'][] = $result['scores']['clarity'];
                $scores['specificity'][] = $result['scores']['specificity'];
                $scores['technical'][] = $result['scores']['technicalAccuracy'];
                if ($spoken && $audio?->speaking_rate) {
                    $scores['wpm'][] = (float) $audio->speaking_rate;
                }
                if ($answer->facialAnalysis?->eye_contact_score !== null) {
                    $scores['eye'][] = (float) $answer->facialAnalysis->eye_contact_score;
                }
                $words += $audio?->word_count ?? count(preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY));
                $fillers += $result['fillerTotal'];
            }
            if (! $scores['overall']) {
                continue;
            }
            $avg = fn (array $list, int $places = 1) => $list ? round(array_sum($list) / count($list), $places) : null;
            $points[] = [
                'session_id' => $session->session_id,
                'date' => ($session->report?->generated_at ?? $session->created_at)?->toIso8601String(),
                'role' => $session->role,
                'interview_type' => $session->interview_type,
                'answers' => count($scores['overall']),
                'overall' => $avg($scores['overall'], 0),
                'relevance' => $avg($scores['relevance']),
                'clarity' => $avg($scores['clarity']),
                'specificity' => $avg($scores['specificity']),
                'technical' => $avg($scores['technical']),
                'filler_rate' => $words > 0 ? round($fillers / $words * 100, 1) : null,
                'speaking_rate' => $avg($scores['wpm'], 0),
                'eye_contact' => $avg($scores['eye'], 0),
            ];
        }

        return response()->json($points);
    }

    /** DELETE /api/interview/sessions/{session} : cascades to questions, answers, scores, report. */
    public function destroy(Request $request, InterviewSession $session): JsonResponse
    {
        $this->authorize('delete', $session);
        $session->delete();

        return response()->json(null, 204);
    }

    /** Validation rules for one answer. Any score or feedback the browser sends is ignored, so none is validated. */
    private function answerRules(string $prefix): array
    {
        $max = self::MAX_ANSWER_CHARS;

        return [
            "{$prefix}question_id" => ['required', 'uuid'],
            "{$prefix}answer_text" => ['nullable', 'string', "max:{$max}"],
            "{$prefix}answer_method" => ['required', 'in:Text,Audio,Video'],
            "{$prefix}attempt_no" => ['required', 'integer', 'min:1', 'max:50'],
            "{$prefix}audio" => ['nullable', 'array'],
            "{$prefix}audio.speaking_rate" => ['nullable', 'numeric', 'min:0', 'max:400'],
            "{$prefix}audio.filler_total" => ['nullable', 'integer', 'min:0', 'max:2000'],
            "{$prefix}audio.silence_count" => ['nullable', 'integer', 'min:0', 'max:500'],
            "{$prefix}facial" => ['nullable', 'array'],
            "{$prefix}facial.dominant_expression" => ['nullable', 'string', 'max:40'],
            "{$prefix}facial.nervous_percent" => ['nullable', 'numeric', 'min:0', 'max:100'],
            "{$prefix}facial.confidence_score" => ['nullable', 'numeric', 'min:0', 'max:100'],
            "{$prefix}facial.eye_contact_score" => ['nullable', 'numeric', 'min:0', 'max:100'],
            "{$prefix}facial.raw_metrics" => ['nullable', 'array', 'max:20'],
        ];
    }

    /** Re-reads the session with a row lock and refuses one that is already finished or cancelled. */
    private function lockOpenSession(InterviewSession $session): InterviewSession
    {
        $locked = InterviewSession::whereKey($session->session_id)->lockForUpdate()->firstOrFail();
        abort_if($locked->status === 'Finish', 409, 'This session is already saved.');
        abort_if($locked->status === 'Cancel', 409, 'This session was discarded and can no longer be changed.');

        return $locked;
    }

    /**
     * Writes one answer with its attempt, server-computed evaluation, speech metrics and facial metrics,
     * replacing any earlier answer to the same question.
     *
     * @return array{answer_id:string, overall_score:int|null}
     */
    private function writeAnswer(InterviewSession $session, InterviewQuestion $question, array $item): array
    {
        // Cascades to answer_attempts, answer_evaluations, audio_analyses and facial_analyses.
        InterviewAnswer::where('session_id', $session->session_id)->where('question_id', $question->question_id)->delete();

        $text = isset($item['answer_text']) ? trim($item['answer_text']) : null;
        $answered = $text !== null && $text !== '' && ! str_starts_with($text, '[Skipped');

        $answer = InterviewAnswer::create([
            'session_id' => $session->session_id,
            'question_id' => $question->question_id,
            'answer_text' => $answered ? $text : null,
            'answer_method' => $item['answer_method'],
            'file_path' => null,
        ]);

        AnswerAttempt::create([
            'question_id' => $question->question_id,
            'answer_id' => $answer->answer_id,
            'attempt_no' => $item['attempt_no'],
        ]);

        if (! $answered) {
            return ['answer_id' => $answer->answer_id, 'overall_score' => null];
        }

        $audio = $item['audio'] ?? null;
        $spoken = $item['answer_method'] !== 'Text';
        $result = AnswerEvaluator::evaluate(
            $question->question_text,
            $text,
            self::DB_TYPE_TO_ENGINE[$question->question_type] ?? (self::DB_TYPE_TO_ENGINE[$session->interview_type] ?? 'behavioral'),
            $session->role === 'General' ? '' : $session->role,
            $session->language === 'Malay',
            isset($audio['filler_total']) ? (int) $audio['filler_total'] : null,
            $spoken && isset($audio['speaking_rate']) ? (float) $audio['speaking_rate'] : null,
        );

        AnswerEvaluation::create([
            'answer_id' => $answer->answer_id,
            'overall_score' => $result['overallScore'],
            'strengths' => implode("\n", $result['strengths']),
            'weaknesses' => implode("\n", $result['weaknesses']),
            'improvements' => implode("\n", $result['improvements']),
            'ai_source' => 'Rule-based',
        ]);

        if ($audio !== null) {
            AudioAnalysis::create([
                'answer_id' => $answer->answer_id,
                'transcript' => $text,
                'word_count' => count(preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY)),
                'speaking_rate' => $spoken && isset($audio['speaking_rate']) ? (float) $audio['speaking_rate'] : null,
                'filler_total' => $result['fillerTotal'],
                'silence_count' => $audio['silence_count'] ?? null,
            ]);
        }

        if (! empty($item['facial'])) {
            $f = $item['facial'];
            FacialAnalysis::create([
                'answer_id' => $answer->answer_id,
                'dominant_expression' => $f['dominant_expression'] ?? null,
                'nervous_percent' => $f['nervous_percent'] ?? null,
                'confidence_score' => $f['confidence_score'] ?? null,
                'eye_contact_score' => $f['eye_contact_score'] ?? null,
                'raw_metrics' => $f['raw_metrics'] ?? null,
            ]);
        }

        return ['answer_id' => $answer->answer_id, 'overall_score' => $result['overallScore']];
    }

    /** The three lines that occur most often across the given newline-separated texts. */
    private function topLines($texts): ?string
    {
        $counts = [];
        foreach ($texts as $text) {
            foreach (preg_split('/\R/', (string) $text, -1, PREG_SPLIT_NO_EMPTY) as $line) {
                $counts[$line] = ($counts[$line] ?? 0) + 1;
            }
        }
        if (! $counts) {
            return null;
        }
        arsort($counts);

        return implode("\n", array_slice(array_keys($counts), 0, 3));
    }
}
