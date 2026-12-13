<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\LearningResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin Learning Resource Management (A2).
 *
 * CRUD operations for learning_resources.
 *
 * Admin access is protected by middleware
 * in routes/web.php.
 *
 * GET /api/learning/resources is handled by
 * LearningController::resources().
 */
class ResourceController extends Controller
{
    /**
     * POST /api/admin/resources
     *
     * Create a new learning resource.
     */
    public function store(Request $request): JsonResponse
    {
        // TODO (Wani):
        // 1. Validate resource information.
        // 2. Create a learning resource.
        // 3. Return the created resource with status 201.

        return response()->json([
            'message' => 'Belum dibina (TODO)'
        ], 501);
    }

    /**
     * PUT /api/admin/resources/{resource}
     *
     * Update an existing learning resource.
     */
    public function update(
        Request $request,
        LearningResource $resource
    ): JsonResponse {
        // TODO (Wani):
        // 1. Validate updated information.
        // 2. Update the existing resource.
        // 3. Return the updated resource.

        return response()->json([
            'message' => 'Belum dibina (TODO)'
        ], 501);
    }

    /**
     * DELETE /api/admin/resources/{resource}
     *
     * Delete a learning resource.
     */
    public function destroy(
        LearningResource $resource
    ): JsonResponse {
        // TODO (Wani):
        // 1. Delete the resource.
        // 2. Return HTTP 204.

        return response()->json([
            'message' => 'Belum dibina (TODO)'
        ], 501);
    }
}