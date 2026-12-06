<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\LearningResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ResourceController extends Controller
{
    private const TYPES = 'Course,Tutorial,Project,Cert,Article,Video,Practice';

    /**
     * POST /api/admin/resources
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'resource_type' => ['required', 'in:' . self::TYPES],
            'skill_name' => ['required', 'string', 'max:120'],
            'resource_url' => ['nullable', 'url', 'max:2000'],
            'skill_tags' => ['sometimes', 'array'],
            'skill_tags.*' => ['string', 'max:60'],
        ]);

        $resource = LearningResource::create($data);

        return response()->json($resource->fresh(), 201);
    }

    /**
     * PUT /api/admin/resources/{resource}
     */
    public function update(Request $request, LearningResource $resource): JsonResponse
    {
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:200'],
            'resource_type' => ['sometimes', 'in:' . self::TYPES],
            'skill_name' => ['sometimes', 'string', 'max:120'],
            'resource_url' => ['nullable', 'url', 'max:2000'],
            'skill_tags' => ['sometimes', 'array'],
            'skill_tags.*' => ['string', 'max:60'],
        ]);

        $resource->fill($data);
        $resource->save();

        return response()->json($resource->fresh());
    }

    /**
     * DELETE /api/admin/resources/{resource}
     */
    public function destroy(LearningResource $resource): JsonResponse
    {
        $resource->delete();

        return response()->json(null, 204);
    }
}