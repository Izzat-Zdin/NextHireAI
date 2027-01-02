<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Admin dashboard (A1): the numbers come from records the app already saves.
 *
 * Runs only on the in-memory SQLite database from phpunit.xml, never on the shared Supabase database.
 */
class AdminDashboardTest extends TestCase
{
    private const TABLES = ['interview_session_summaries', 'resume', 'readiness_checks', 'learning_progress', 'learning_resources', 'users'];

    protected function setUp(): void
    {
        parent::setUp();

        $this->assertSame('sqlite', DB::getDriverName(), 'Refusing to run: tests must use the in-memory SQLite database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        (require database_path('migrations/2026_11_14_041024_create_users_table.php'))->up();
        $this->table('interview_session_summaries', ['session_id', 'user_id', 'status', 'average_score', 'created_at', 'completed_at']);
        $this->table('resume', ['analysis_id', 'user_id', 'overall_score', 'missing_keywords', 'analyzed_at', 'uploaded_at']);
        $this->table('readiness_checks', ['check_id', 'user_id']);
        $this->table('learning_progress', ['progress_id', 'user_id', 'resource_id', 'status', 'completed_at']);
        $this->table('learning_resources', ['resource_id', 'title', 'skill_tags']);

        // A Wednesday, so "this week" started on Monday 28 December.
        Carbon::setTestNow('2026-12-30 04:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
        parent::tearDown();
    }

    private function table(string $name, array $columns): void
    {
        Schema::create($name, function (Blueprint $table) use ($columns) {
            foreach ($columns as $column) {
                $table->string($column)->nullable();
            }
        });
    }

    private function makeUser(string $role, string $name, string $joined): User
    {
        $user = new User;
        $user->forceFill([
            'user_id' => (string) Str::uuid(),
            'full_name' => $name,
            'email' => Str::random(8).'@example.test',
            'password' => 'password123',
            'role' => $role,
            'status' => 'active',
            'created_at' => $joined,
        ])->save();

        return $user;
    }

    private function interview(User $user, string $status, ?string $score, string $at): void
    {
        DB::table('interview_session_summaries')->insert([
            'session_id' => (string) Str::uuid(), 'user_id' => $user->user_id, 'status' => $status,
            'average_score' => $score, 'created_at' => $at, 'completed_at' => $at,
        ]);
    }

    public function test_it_counts_users_and_their_activity_without_admins(): void
    {
        $admin = $this->makeUser('admin', 'Admin', '2026-11-01 00:00:00');
        $ali = $this->makeUser('user', 'Ali', '2026-12-01 00:00:00');
        $this->makeUser('user', 'Siti', '2026-12-29 00:00:00');

        $this->interview($ali, 'Finish', '50', '2026-12-15 04:00:00');
        $this->interview($ali, 'Finish', '80', '2026-12-29 04:00:00');
        $this->interview($ali, 'Cancel', '10', '2026-12-29 05:00:00');
        $this->interview($admin, 'Finish', '100', '2026-12-29 06:00:00');
        DB::table('resume')->insert([
            'analysis_id' => (string) Str::uuid(), 'user_id' => $ali->user_id, 'overall_score' => '64',
            'missing_keywords' => '{Docker,SQL}', 'analyzed_at' => '2026-12-30 01:00:00',
        ]);
        DB::table('learning_resources')->insert(['resource_id' => 'r1', 'title' => 'SQL basics', 'skill_tags' => '{sql}']);

        $data = $this->actingAs($admin)->getJson('/api/admin/dashboard')->assertOk()->json();

        $this->assertSame(2, $data['users']['total']);
        $this->assertSame(1, end($data['users']['weekly']));
        $this->assertSame(2, $data['interviews']['total']);
        $this->assertSame([0, 0, 0, 0, 0, 1, 0, 1], $data['interviews']['weekly']);
        $this->assertSame('2026-12-28', end($data['weeks']));
        $this->assertSame(65, $data['score']['average']);
        $this->assertSame(50, $data['score']['previous']);
        $this->assertSame([0, 1, 0, 1], array_column($data['scoreRanges'], 'count'));
        $this->assertSame(['signedUp' => 2, 'resume' => 1, 'interview' => 1, 'readiness' => 0, 'learning' => 0], $data['journey']);
        $this->assertSame(['Docker', 'SQL'], array_column($data['missingSkills'], 'skill'));
        $this->assertSame(['sql' => 1], $data['coursesByTag']);
        $this->assertSame(['resume', 'interview', 'joined', 'interview', 'joined'], array_column($data['recent'], 'kind'));
    }

    public function test_it_works_before_anyone_has_signed_up(): void
    {
        $admin = $this->makeUser('admin', 'Admin', '2026-11-01 00:00:00');

        $this->actingAs($admin)->getJson('/api/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('users.total', 0)
            ->assertJsonPath('score.average', null)
            ->assertJsonPath('recent', []);
    }

    public function test_only_admins_can_see_it(): void
    {
        $user = $this->makeUser('user', 'Ali', '2026-12-01 00:00:00');

        $this->actingAs($user)->getJson('/api/admin/dashboard')->assertForbidden();
    }

    public function test_admins_land_on_the_dashboard(): void
    {
        $this->actingAs($this->makeUser('admin', 'Admin', '2026-11-01 00:00:00'))->get('/')->assertRedirect('/admin');
    }
}
