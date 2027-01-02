<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\InterviewSessionSummary;
use App\Models\LearningProgress;
use App\Models\LearningResource;
use App\Models\ReadinessCheck;
use App\Models\Resume;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Collection;

/**
 * Admin dashboard (A1). Every number is worked out from records the app already saves, so it
 * needs no table of its own. Admin accounts are left out: the page is about the users.
 */
class DashboardController extends Controller
{
    private const WEEKS = 8;

    private const RECENT = 6;

    private const TOP_SKILLS = 5;

    /** Weeks start on Monday, Malaysian time. */
    private const TIMEZONE = 'Asia/Kuala_Lumpur';

    /** GET /api/admin/dashboard */
    public function show(): JsonResponse
    {
        $users = User::where('role', '!=', 'admin')->get(['user_id', 'full_name', 'email', 'created_at'])->keyBy('user_id');
        $ids = $users->keys()->all();

        $interviews = InterviewSessionSummary::whereIn('user_id', $ids)
            ->where('status', 'Finish')
            ->get(['session_id', 'user_id', 'average_score', 'created_at', 'completed_at'])
            ->map(fn ($row) => [
                'user_id' => $row->user_id,
                'score' => $row->average_score,
                'at' => $this->local($row->completed_at ?? $row->created_at),
            ]);

        $resumes = Resume::whereIn('user_id', $ids)
            ->get(['analysis_id', 'user_id', 'overall_score', 'missing_keywords', 'analyzed_at', 'uploaded_at'])
            ->map(fn ($row) => [
                'user_id' => $row->user_id,
                'score' => $row->overall_score,
                'missing' => $row->missing_keywords ?? [],
                'at' => $this->local($row->analyzed_at ?? $row->uploaded_at),
            ]);

        $learning = LearningProgress::whereIn('user_id', $ids)
            ->whereIn('status', ['In Progress', 'Completed'])
            ->get(['progress_id', 'user_id', 'resource_id', 'status', 'completed_at']);

        $resources = LearningResource::get(['resource_id', 'title', 'skill_tags']);

        $joined = $users->map(fn (User $user) => ['user_id' => $user->user_id, 'at' => $this->local($user->created_at)])->values();
        $scored = $interviews->whereNotNull('score')->values();
        $starts = $this->weekStarts();

        return response()->json([
            'weeks' => $starts->map(fn (CarbonImmutable $start) => $start->toDateString()),
            'users' => [
                'total' => $users->count(),
                'weekly' => $this->perWeek($joined, $starts),
                'running' => $starts->map(fn ($start) => $this->before($joined, $start->addWeek())->count()),
            ],
            'interviews' => ['total' => $interviews->count(), 'weekly' => $this->perWeek($interviews, $starts)],
            'resumes' => ['total' => $resumes->count(), 'weekly' => $this->perWeek($resumes, $starts)],
            'score' => [
                'average' => $this->average($scored),
                'running' => $starts->map(fn ($start) => $this->average($this->before($scored, $start->addWeek()))),
                'previous' => $this->average($this->before($scored, $starts->last())),
            ],
            'journey' => [
                'signedUp' => $users->count(),
                'resume' => $resumes->pluck('user_id')->unique()->count(),
                'interview' => $interviews->pluck('user_id')->unique()->count(),
                'readiness' => ReadinessCheck::whereIn('user_id', $ids)->distinct()->count('user_id'),
                'learning' => $learning->pluck('user_id')->unique()->count(),
            ],
            'scoreRanges' => [
                ['label' => '0–39', 'count' => $scored->filter(fn ($row) => round($row['score']) < 40)->count()],
                ['label' => '40–59', 'count' => $scored->filter(fn ($row) => round($row['score']) >= 40 && round($row['score']) < 60)->count()],
                ['label' => '60–79', 'count' => $scored->filter(fn ($row) => round($row['score']) >= 60 && round($row['score']) < 80)->count()],
                ['label' => '80–100', 'count' => $scored->filter(fn ($row) => round($row['score']) >= 80)->count()],
            ],
            'missingSkills' => $resumes->flatMap(fn ($row) => array_unique($row['missing']))
                ->countBy()
                ->sortDesc()
                ->take(self::TOP_SKILLS)
                ->map(fn ($count, $skill) => ['skill' => (string) $skill, 'resumes' => $count])
                ->values(),
            // How many learning resources carry each skill tag, to spot skills without a course.
            'coursesByTag' => (object) $resources->flatMap(fn ($row) => array_unique($row->skill_tags ?? []))->countBy()->all(),
            'recent' => $this->recent($users, $joined, $interviews, $resumes, $learning, $resources->pluck('title', 'resource_id')),
        ]);
    }

    /** The newest things users did, newest first. */
    private function recent(Collection $users, Collection $joined, Collection $interviews, Collection $resumes, Collection $learning, Collection $titles): Collection
    {
        $courses = $learning
            ->filter(fn ($row) => $row->status === 'Completed' && $row->completed_at && $titles->has($row->resource_id))
            ->map(fn ($row) => [
                'user_id' => $row->user_id,
                'title' => $titles[$row->resource_id],
                'at' => $this->local($row->completed_at),
            ]);

        return collect(['joined' => $joined, 'interview' => $interviews, 'resume' => $resumes, 'course' => $courses])
            ->flatMap(fn (Collection $rows, string $kind) => $rows->filter(fn ($row) => $row['at'])->map(fn ($row) => ['kind' => $kind] + $row)->values())
            ->sortByDesc(fn ($row) => $row['at']->getTimestamp())
            ->take(self::RECENT)
            ->map(fn ($row) => [
                'kind' => $row['kind'],
                'userId' => $row['user_id'],
                'name' => $users[$row['user_id']]->full_name ?: $users[$row['user_id']]->email,
                'score' => isset($row['score']) ? (int) round($row['score']) : null,
                'title' => $row['title'] ?? null,
                'at' => $row['at']->utc()->toISOString(),
            ])
            ->values();
    }

    /** Monday of each of the last eight weeks, this week last. */
    private function weekStarts(): Collection
    {
        $thisWeek = CarbonImmutable::now(self::TIMEZONE)->startOfWeek(CarbonImmutable::MONDAY);

        return collect(range(self::WEEKS - 1, 0))->map(fn (int $ago) => $thisWeek->subWeeks($ago));
    }

    private function perWeek(Collection $rows, Collection $starts): Collection
    {
        return $starts->map(fn ($start) => $rows->filter(fn ($row) => $row['at'] && $row['at'] >= $start && $row['at'] < $start->addWeek())->count());
    }

    private function before(Collection $rows, CarbonImmutable $moment): Collection
    {
        return $rows->filter(fn ($row) => $row['at'] && $row['at'] < $moment);
    }

    private function average(Collection $rows): ?int
    {
        return $rows->isEmpty() ? null : (int) round($rows->avg('score'));
    }

    private function local(mixed $value): ?CarbonImmutable
    {
        return $value ? CarbonImmutable::parse($value)->setTimezone(self::TIMEZONE) : null;
    }
}
