<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * POST /api/interview/transcribe : sends one answer's audio to Deepgram with filler words kept, and returns
 * that transcript. The interview room uses it to count "um", "uh", "hmm" and similar sounds that the
 * browser's own speech recognition leaves out, and to turn an uploaded audio/video answer into text.
 * The audio is not stored.
 *
 * POST /api/interview/transcribe/token : a 30-second Deepgram token so the browser can stream the answer
 * live to Deepgram (the real key never leaves the server). The open stream keeps working after it expires.
 *
 * Off unless DEEPGRAM_API_KEY is set (the room then never calls it).
 */
class InterviewTranscriptionController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $key = config('services.deepgram.key');
        abort_unless(filled($key), 503, 'Filler transcription is not configured.');

        $data = $request->validate([
            // 4 MB keeps the request under the hosting body limit; that is several minutes of Opus audio.
            'audio' => ['required', 'file', 'max:4096', 'mimetypes:audio/webm,video/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,audio/x-wav,audio/x-m4a,audio/aac,audio/flac,video/mp4,video/quicktime,application/octet-stream'],
            'language' => ['required', 'in:en,ms'],
            // Uploaded answers: if nothing is heard in the session language, try the other one (en <-> ms).
            'any_language' => ['sometimes', 'boolean'],
        ]);

        $file = $data['audio'];
        $body = file_get_contents($file->getRealPath());
        $type = $file->getMimeType() ?: 'audio/webm';
        $language = $data['language'];

        $transcript = $this->transcribe($key, $body, $type, $language);
        if ($transcript === '' && $request->boolean('any_language')) {
            $other = $language === 'en' ? 'ms' : 'en';
            $retry = $this->transcribe($key, $body, $type, $other);
            if ($retry !== '') {
                [$transcript, $language] = [$retry, $other];
            }
        }

        return response()->json(['transcript' => $transcript, 'language' => $language]);
    }

    /** One Deepgram request; returns the transcript ('' when no speech was heard). */
    private function transcribe(string $key, string $body, string $type, string $language): string
    {
        $response = Http::withHeaders(['Authorization' => 'Token '.$key])
            ->timeout(25)
            ->withBody($body, $type)
            ->post('https://api.deepgram.com/v1/listen?'.http_build_query([
                'model' => config('services.deepgram.model', 'nova-2'),
                'language' => $language,
                'filler_words' => 'true',
                'punctuate' => 'true',
            ]));

        if (! $response->successful()) {
            Log::warning('Deepgram transcription failed', ['status' => $response->status(), 'body' => mb_substr($response->body(), 0, 300)]);
            abort(502, 'The filler transcription service did not respond.');
        }

        return trim((string) $response->json('results.channels.0.alternatives.0.transcript', ''));
    }

    public function token(): JsonResponse
    {
        $key = config('services.deepgram.key');
        abort_unless(filled($key) && config('services.deepgram.live'), 503, 'Live transcription is not configured.');

        $response = Http::withHeaders(['Authorization' => 'Token '.$key])
            ->timeout(10)
            ->post('https://api.deepgram.com/v1/auth/grant', ['ttl_seconds' => 30]);

        if (! $response->successful() || ! filled($response->json('access_token'))) {
            Log::warning('Deepgram token grant failed', ['status' => $response->status(), 'body' => mb_substr($response->body(), 0, 300)]);
            abort(502, 'The live transcription service did not respond.');
        }

        return response()->json([
            'token' => (string) $response->json('access_token'),
            'model' => (string) config('services.deepgram.live_model', 'nova-2'),
        ]);
    }
}
