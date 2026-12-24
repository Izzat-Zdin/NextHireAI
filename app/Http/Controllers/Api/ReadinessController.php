<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ReadinessCheck;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * Module 4: the signed-in user's own readiness checks (always filtered by their user_id).
 *
 * Until database/sql/20261225000001_readiness_checks.sql is run the table is missing: `available`
 * is false and the page keeps the answers in the browser.
 */
class ReadinessController extends Controller
{
    /** GET /api/readiness : the latest check. */
    public function show(Request $request): JsonResponse
    {
        try {
            $check = ReadinessCheck::where('user_id', $request->user()->user_id)->orderByDesc('assessed_at')->first();
        } catch (QueryException $e) {
            throw_unless($this->tableMissing($e), $e);

            return response()->json(['available' => false, 'check' => null]);
        }

        return response()->json(['available' => true, 'check' => $check ? $this->present($check) : null]);
    }

    /** GET /api/readiness/history : the last 50 checks, newest first (Module 6 draws the readiness graph from them). */
    public function history(Request $request): JsonResponse
    {
        try {
            $checks = ReadinessCheck::where('user_id', $request->user()->user_id)->orderByDesc('assessed_at')->limit(50)->get();
        } catch (QueryException $e) {
            throw_unless($this->tableMissing($e), $e);

            return response()->json([]);
        }

        return response()->json($checks->map(fn (ReadinessCheck $check) => $this->present($check))->values());
    }

    /** POST /api/readiness  body: { role, ratings: { "skill:sql": 1-5, ... }, assessed_at } */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'role' => ['required', 'string', 'max:80'],
            'ratings' => ['required', 'array', 'min:1', 'max:40'],
            'ratings.*' => ['required', 'integer', 'between:1,5'],
            'assessed_at' => ['required', 'date'],
        ]);

        // Whole seconds, and never in the future (the browser clock may be wrong).
        $assessedAt = Carbon::parse($data['assessed_at'])->utc()->min(now())->startOfSecond();

        try {
            // The same check sent twice (two open tabs) stays one row.
            $check = ReadinessCheck::updateOrCreate(
                ['user_id' => $request->user()->user_id, 'assessed_at' => $assessedAt],
                ['role' => $data['role'], 'ratings' => $data['ratings']],
            );
        } catch (QueryException $e) {
            throw_unless($this->tableMissing($e), $e);

            return response()->json(['available' => false, 'check' => null]);
        }

        return response()->json(['available' => true, 'check' => $this->present($check)]);
    }

    private function present(ReadinessCheck $check): array
    {
        return ['role' => $check->role, 'ratings' => $check->ratings, 'assessed_at' => $check->assessed_at->toISOString()];
    }

    /** 42P01 = undefined table (PostgreSQL). */
    private function tableMissing(QueryException $e): bool
    {
        return $e->getCode() === '42P01';
    }
}
