<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;

/**
 * Module 1: the signed-in user's own users row. full_name and the profile photo are editable;
 * role/status are admin-managed.
 */
class ProfileController extends Controller
{
    /** GET /api/profile */
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json($user->toProfileArray());
    }

    /** PUT /api/profile  body: { full_name } */
    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'full_name' => ['required', 'string', 'min:1', 'max:120'],
        ]);

        $user = $request->user();

        $user->full_name = trim(preg_replace('/\s+/', ' ', $data['full_name']));
        $user->updated_at = now();
        $user->save();

        return response()->json($user->fresh()->toProfileArray());
    }

    /** Largest decoded photo accepted. The browser resizes to 256x256 JPEG first (about 10-40 KB). */
    private const PHOTO_MAX_BYTES = 300 * 1024;

    private const PHOTO_MAX_SIDE = 1024;

    /**
     * POST /api/profile/photo  body: { photo: "data:image/jpeg;base64,..." }
     * Stored inline in users.avatar_url (a text column), so no file storage is needed on Vercel.
     */
    public function updatePhoto(Request $request): JsonResponse
    {
        $data = $request->validate([
            'photo' => ['required', 'string', 'max:'.(int) ceil(self::PHOTO_MAX_BYTES * 4 / 3 + 64)],
        ]);

        if (! preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $data['photo'], $m)) {
            throw ValidationException::withMessages(['photo' => 'Upload a JPG, PNG or WebP image.']);
        }

        $bytes = base64_decode($m[2], true);
        $info = $bytes === false ? false : @getimagesizefromstring($bytes);
        $allowed = [IMAGETYPE_JPEG => 'jpeg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp'];

        if ($bytes === false || $info === false || ! isset($allowed[$info[2]])) {
            throw ValidationException::withMessages(['photo' => 'That file is not a valid image.']);
        }
        if (strlen($bytes) > self::PHOTO_MAX_BYTES || $info[0] > self::PHOTO_MAX_SIDE || $info[1] > self::PHOTO_MAX_SIDE) {
            throw ValidationException::withMessages(['photo' => 'The image is too large. Try a smaller photo.']);
        }

        $user = $request->user();
        // Rebuild the data URL from the detected type so the stored MIME always matches the bytes.
        $user->avatar_url = 'data:image/'.$allowed[$info[2]].';base64,'.base64_encode($bytes);
        $user->updated_at = now();
        $user->save();

        return response()->json($user->fresh()->toProfileArray());
    }

    /** DELETE /api/profile/photo: back to initials (Google users get their Google photo on next sign-in). */
    public function destroyPhoto(Request $request): JsonResponse
    {
        $user = $request->user();
        $user->avatar_url = null;
        $user->updated_at = now();
        $user->save();

        return response()->json($user->fresh()->toProfileArray());
    }

    /** GET /profile/photo/{user}: the uploaded photo as an image (signed-in users only). */
    public function photo(User $user): Response
    {
        abort_unless($user->hasUploadedPhoto(), 404);

        [$meta, $payload] = explode(',', $user->avatar_url, 2);
        $mime = substr($meta, 5, strpos($meta, ';') - 5);
        $bytes = base64_decode($payload, true);
        abort_if($bytes === false, 404);

        return response($bytes, 200, [
            'Content-Type' => $mime,
            'Content-Length' => (string) strlen($bytes),
            // The URL carries a version (?v=...) that changes with the photo, so it can be cached.
            'Cache-Control' => 'private, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** PUT /api/profile/password  body: { current_password, password, password_confirmation } */
    public function updatePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            // Asked again, so an unlocked laptop is not enough to take over the account.
            'current_password' => ['required', 'string', 'current_password'],
            'password' => ['required', 'confirmed', Rules\Password::min(8), 'different:current_password'],
        ], [
            'current_password.current_password' => 'Your current password is not correct.',
            'password.different' => 'Choose a new password that is different from your current one.',
        ]);

        $request->user()->forceFill(['password' => $data['password']])->save();

        return response()->json(['ok' => true]);
    }
}