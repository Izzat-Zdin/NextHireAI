<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LearningProgress;
use App\Models\LearningResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Module 5: learning resources (read for everyone signed in) and the user's own learning_progress rows.
 *
 * GET /api/learning/resources and GET /api/learning/progress are also read by
 * resources/js/lib/insights.ts (Dashboard, Readiness, Progress, Profile).
 */
class LearningController extends Controller
{
    /** GET /api/learning/resources : the whole catalogue, A–Z. */
    public function resources(): JsonResponse
    {
        return response()->json(
            LearningResource::orderBy('title')->get()->map(fn (LearningResource $r) => $this->present($r))->values()
        );
    }

    /** GET /api/learning/resources/{resource} : route model binding returns 404 for an unknown id. */
    public function resource(LearningResource $resource): JsonResponse
    {
        return response()->json($this->present($resource));
    }

    /**
     * GET /api/learning/progress
     * Get learning progress for the logged-in user.
     */
    public function progress(Request $request): JsonResponse
    {
        $userId = $request->user()->user_id;

        $progress = LearningProgress::where('user_id', $userId)->get();

        return response()->json($progress, 200);
    }

    /**
     * PUT /api/learning/resources/{resource}/progress
     * Create or update learning progress.
     */
    public function upsertProgress(
        Request $request,
        LearningResource $resource
    ): JsonResponse {
        // Validate incoming data
        $data = $request->validate([
            'status' => [
                'required',
                Rule::in([
                    'Not Started',
                    'In Progress',
                    'Completed',
                ]),
            ],
            'progress_percent' => [
                'required',
                'integer',
                'min:0',
                'max:100',
            ],
            'completed_at' => [
                'nullable',
                'date',
            ],
        ]);

        // Get logged-in user ID
        $userId = $request->user()->user_id;

        // Create new progress or update existing progress
        $row = LearningProgress::updateOrCreate(
            [
                'user_id' => $userId,
                'resource_id' => $resource->resource_id,
            ],
            [
                'status' => $data['status'],
                'progress_percent' => $data['progress_percent'],
                'completed_at' => $data['completed_at'] ?? null,
            ]
        );

        // Return updated progress
        return response()->json($row->fresh(), 200);
    }

    /**
     * DELETE /api/learning/resources/{resource}/progress
     * Remove resource from user's learning plan.
     */
    public function removeProgress(
        Request $request,
        LearningResource $resource
    ): JsonResponse {
        $userId = $request->user()->user_id;

        LearningProgress::where('user_id', $userId)
            ->where('resource_id', $resource->resource_id)
            ->delete();

        return response()->json(null, 204);
    }

    private function present(LearningResource $r): array
    {
        return [
            'resource_id' => $r->resource_id,
            'title' => $r->title,
            'resource_type' => $r->resource_type,
            'skill_name' => $r->skill_name,
            'resource_url' => $r->resource_url,
            'skill_tags' => $r->skill_tags,
        ];
    }
}
