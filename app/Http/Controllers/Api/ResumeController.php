<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Resume;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/**
 * Module 2: AI Resume Analyzer. Parsing and scoring happen in the browser (resumeParser.ts +
 * resumeAnalysis.ts); this controller stores the original file on the private disk and the
 * analysis in public.resume.
 *
 * TODO (Shafinaz): bina semula controller ini. Ikut corak InterviewSessionController.php.
 * Imports yang anda akan perlukan: Illuminate\Support\Facades\Storage, Illuminate\Support\Facades\URL.
 * Constants asal (letak dalam class):
 *   private const MAX_STORED_TEXT = 20000;                 // had aksara extracted_text yang disimpan
 *   private const MAX_FILE_BYTES = 5 * 1024 * 1024;        // 5 MB, sama dengan resumeParser.ts
 *   private const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'txt'];
 */

class ResumeController extends Controller
{

   private const MAX_STORED_TEXT = 20000;

    private const MAX_FILE_BYTES = 5 * 1024 * 1024;

    private const ALLOWED_EXTENSIONS = [
        'pdf',
        'doc',
        'docx',
        'txt',
    ];

    /** GET /api/resumes?limit= : the user's analyses, newest first. */
   public function index(Request $request): JsonResponse
{
    $limit = min(
        500,
        max(
            1,
            (int) $request->query('limit', 50)
        )
    );

    $rows = Resume::where(
            'user_id',
            $request->user()->user_id
        )
        ->orderByDesc('uploaded_at')
        ->limit($limit)
        ->get();

    return response()->json($rows);
}

    /** POST /api/resumes (multipart): file + analysis fields. */
    public function store(Request $request): JsonResponse
{

    $data = $request->validate([
        'file_name' => ['required', 'string', 'max:255'],
        'file_size' => ['nullable', 'integer', 'min:0'],
        'target_role' => ['required', 'string', 'max:120'],
        'job_description' => ['nullable', 'string'],
        'extracted_text' => ['nullable', 'string'],
        'analysis' => ['required', 'json'],
        'feedback' => ['nullable', 'string'],
        'analyzed_at' => ['nullable', 'date'],
    ]);

    $analysis = json_decode(
        $data['analysis'],
        true
    ) ?: [];

    $user = $request->user();

    $filePath = null;
    $warning = null;

    if ($request->hasFile('file')) {

        $file = $request->file('file');

        $extension = strtolower(
            $file->getClientOriginalExtension()
        );

        $validFile =
            $file->isValid() &&
            in_array(
                $extension,
                self::ALLOWED_EXTENSIONS,
                true
            ) &&
            $file->getSize() <= self::MAX_FILE_BYTES;

        if ($validFile) {

            try {

                $folder =
                    'resumes/' .
                    $user->user_id;

                $safeName =
                    now()->getTimestampMs() .
                    '-' .
                    $file->getClientOriginalName();

               $filePath = $file->storeAs(
               $folder,
               $safeName,
               config('nexthire.resume_disk')
            );

            } catch (\Throwable $e) {
                    $warning =
        'Your analysis was saved, but the original file could not be stored. Download will be unavailable for this report.';
            }

        } else {

            $warning =
                'Your analysis was saved, but the original file could not be stored. Download will be unavailable for this report.';
        }
    }

    $row = Resume::create([

        'user_id' => $user->user_id,

        'file_name' => $data['file_name'],

        'file_path' => $filePath,

        'file_size' => $data['file_size'] ?? null,

        'target_role' => $data['target_role'],

        'job_description' =>
            blank($data['job_description'] ?? null)
                ? null
                : $data['job_description'],

        'extracted_text' => mb_substr(
            (string) ($data['extracted_text'] ?? ''),
            0,
            self::MAX_STORED_TEXT
        ),

        'overall_score' => max(
            0,
            min(
                100,
                (float) (
                    $analysis['overall_score']
                    ?? 0
                )
            )
        ),

        'scores' =>
            is_array($analysis['scores'] ?? null)
                ? $analysis['scores']
                : new \stdClass(),

        'sections' =>
            is_array($analysis['sections'] ?? null)
                ? $analysis['sections']
                : new \stdClass(),

        'detected_skills' =>
            $analysis['detected_skills'] ?? [],

        'matched_keywords' =>
            $analysis['matched_keywords'] ?? [],

        'missing_keywords' =>
            $analysis['missing_keywords'] ?? [],

        'strengths' =>
            $analysis['strengths'] ?? [],

        'weaknesses' =>
            $analysis['weaknesses'] ?? [],

        'suggestions' =>
            $analysis['suggestions'] ?? [],

        'summary' =>
            $analysis['summary'] ?? null,

        'feedback' =>
            $data['feedback'] ?? null,

        'uploaded_at' => now(),

        'analyzed_at' =>
            $data['analyzed_at'] ?? now(),
    ]);

    return response()->json([
        'row' => $row->fresh(),
        'warning' => $warning,
    ], 201);
}

    /** GET /api/resumes/{resume} */
    public function show(
    Request $request,
    Resume $resume
): JsonResponse
{
    //$this->authorize('view', $resume);

    return response()->json($resume);
}

    /** DELETE /api/resumes/{resume}: row + stored file. */
   public function destroy(
    Request $request,
    Resume $resume
): JsonResponse
{
    // Uncomment balik bila policy siap
    // $this->authorize('delete', $resume);

    $path = $resume->file_path;

    $resume->delete();

    if ($path) {

        Storage::disk(
            config('nexthire.resume_disk')
        )->delete($path);

    }

    return response()->json(
        null,
        204
    );
}

    /** GET /api/resumes/download-url?path= : a 60-second signed link to the stored file (owner only). */
   public function downloadUrl(
    Request $request
): JsonResponse
{
    $path = (string) $request->query('path', '');

    $resume = Resume::where(
        'user_id',
        $request->user()->user_id
    )
    ->where(
        'file_path',
        $path
    )
    ->firstOrFail();

    $disk = Storage::disk(
        config('nexthire.resume_disk')
    );

    abort_unless(
        $disk->exists($resume->file_path),
        404,
        'The original file could not be found.'
    );

    $url = URL::temporarySignedRoute(
        'resume.download',
        now()->addSeconds(60),
        [
            'resume' => $resume->analysis_id,
        ]
    );

    return response()->json([
        'url' => $url,
    ]);
}
    /** GET /resume/{resume}/download (signed): streams the original file to its owner. */
    public function download(
    Request $request,
    Resume $resume
): StreamedResponse
{
    // nanti boleh hidupkan balik policy
    // $this->authorize('view', $resume);

    abort_unless(
        $resume->file_path,
        404
    );

    $disk = Storage::disk(
        config('nexthire.resume_disk')
    );

    abort_unless(
        $disk->exists(
            $resume->file_path
        ),
        404
    );

    return $disk->download(
        $resume->file_path,
        $resume->file_name
    );
}

    // TODO (Shafinaz): tambah semula helper private sanitizeFileName(string $name): string
    //   - pisah nama pada titik terakhir (jika titik di index > 0): $base dan $ext
    //   - $ext = lowercase, buang semua aksara selain [a-z0-9.]
    //   - $base: ganti setiap run aksara selain [a-zA-Z0-9._-] dengan '-', gabung '-' berulang jadi satu,
    //     trim '-' dan '.' di hujung, potong ke 80 aksara; jika kosong guna 'resume'
    //   - return $safeBase.$ext       (sama seperti sanitizeFileName dalam resumeService.ts)
}
