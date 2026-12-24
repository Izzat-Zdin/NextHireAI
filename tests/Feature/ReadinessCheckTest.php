<?php

namespace Tests\Feature;

use App\Models\ReadinessCheck;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Module 4: GET and POST /api/readiness.
 *
 * Runs only on the in-memory SQLite database from phpunit.xml, never on the shared Supabase database.
 */
class ReadinessCheckTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->assertSame('sqlite', DB::getDriverName(), 'Refusing to run: tests must use the in-memory SQLite database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        (require database_path('migrations/2026_11_14_041024_create_users_table.php'))->up();
        // Same columns as database/sql/20261225000001_readiness_checks.sql.
        Schema::create('readiness_checks', function (Blueprint $table) {
            $table->uuid('check_id')->primary();
            $table->uuid('user_id');
            $table->string('role', 80);
            $table->json('ratings');
            $table->timestampTz('assessed_at');
            $table->unique(['user_id', 'assessed_at']);
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('readiness_checks');
        Schema::dropIfExists('users');
        parent::tearDown();
    }

    private function makeUser(): User
    {
        $user = new User;
        $user->forceFill([
            'user_id' => (string) Str::uuid(),
            'full_name' => 'Test User',
            'email' => Str::random(8).'@example.test',
            'password' => 'password123',
            'role' => 'user',
            'status' => 'active',
        ])->save();

        return $user;
    }

    private function body(array $changes = []): array
    {
        return array_merge(['role' => 'Data Analyst', 'ratings' => ['skill:sql' => 4, 'star' => 3], 'assessed_at' => '2026-12-20T10:00:00.123Z'], $changes);
    }

    public function test_a_saved_check_comes_back_and_the_newest_wins(): void
    {
        $user = $this->makeUser();
        $this->actingAs($user)->getJson('/api/readiness')->assertOk()->assertExactJson(['available' => true, 'check' => null]);

        $this->postJson('/api/readiness', $this->body(['role' => 'Software Engineer', 'assessed_at' => '2026-12-21T10:00:00Z']))->assertOk();
        $this->postJson('/api/readiness', $this->body())->assertOk();

        $this->getJson('/api/readiness')->assertOk()->assertJsonPath('check.role', 'Software Engineer')->assertJsonPath('check.ratings', ['skill:sql' => 4, 'star' => 3]);
        $this->assertSame(2, ReadinessCheck::count());
    }

    public function test_history_lists_only_the_users_own_checks_newest_first(): void
    {
        $this->actingAs($this->makeUser())->postJson('/api/readiness', $this->body())->assertOk();
        $this->actingAs($this->makeUser());
        $this->getJson('/api/readiness/history')->assertOk()->assertExactJson([]);
        foreach (['2026-12-01T00:00:00Z', '2026-12-03T00:00:00Z', '2026-12-02T00:00:00Z'] as $time) {
            $this->postJson('/api/readiness', $this->body(['assessed_at' => $time]))->assertOk();
        }

        $times = array_column($this->getJson('/api/readiness/history')->assertOk()->json(), 'assessed_at');
        $this->assertSame(['2026-12-03T00:00:00.000000Z', '2026-12-02T00:00:00.000000Z', '2026-12-01T00:00:00.000000Z'], $times);
    }

    public function test_the_same_check_sent_twice_is_one_row(): void
    {
        $this->actingAs($this->makeUser());
        $this->postJson('/api/readiness', $this->body())->assertOk()->assertJsonPath('check.assessed_at', '2026-12-20T10:00:00.000000Z');
        $this->postJson('/api/readiness', $this->body())->assertOk();

        $this->assertSame(1, ReadinessCheck::count());
    }

    public function test_users_only_see_their_own_check(): void
    {
        $this->actingAs($this->makeUser())->postJson('/api/readiness', $this->body())->assertOk();

        $this->actingAs($this->makeUser())->getJson('/api/readiness')->assertOk()->assertJsonPath('check', null);
    }

    public function test_a_time_in_the_future_is_saved_as_now(): void
    {
        $this->travelTo('2026-12-25 08:00:00');
        $this->actingAs($this->makeUser())->postJson('/api/readiness', $this->body(['assessed_at' => '2030-01-01T00:00:00Z']))
            ->assertJsonPath('check.assessed_at', '2026-12-25T08:00:00.000000Z');
    }

    public function test_bad_input_and_guests_are_rejected(): void
    {
        $this->getJson('/api/readiness')->assertUnauthorized();
        $this->postJson('/api/readiness', $this->body())->assertUnauthorized();
        $this->getJson('/api/readiness/history')->assertUnauthorized();

        $this->actingAs($this->makeUser());
        foreach ([['ratings' => []], ['ratings' => ['star' => 9]], ['role' => ''], ['assessed_at' => 'soon']] as $bad) {
            $this->postJson('/api/readiness', $this->body($bad))->assertStatus(422);
        }
        $this->assertSame(0, ReadinessCheck::count());
    }
}
