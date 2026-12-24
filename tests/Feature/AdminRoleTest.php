<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Admin users (A1): nobody can be made an admin in the app; admin access can only be taken away.
 *
 * Runs only on the in-memory SQLite database from phpunit.xml, never on the shared Supabase database.
 */
class AdminRoleTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->assertSame('sqlite', DB::getDriverName(), 'Refusing to run: tests must use the in-memory SQLite database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        (require database_path('migrations/2026_11_14_041024_create_users_table.php'))->up();
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('users');
        parent::tearDown();
    }

    private function makeUser(string $role): User
    {
        $user = new User;
        $user->forceFill([
            'user_id' => (string) Str::uuid(),
            'full_name' => 'Test User',
            'email' => Str::random(8).'@example.test',
            'password' => 'password123',
            'role' => $role,
            'status' => 'active',
        ])->save();

        return $user;
    }

    private function setRole(User $by, User $user, string $role)
    {
        return $this->actingAs($by)->patchJson("/api/admin/users/{$user->user_id}/role", ['role' => $role]);
    }

    public function test_an_admin_cannot_make_a_user_an_admin(): void
    {
        $user = $this->makeUser('user');

        $this->setRole($this->makeUser('admin'), $user, 'admin')->assertStatus(422)->assertJsonValidationErrors('role');

        $this->assertSame('user', $user->fresh()->role);
    }

    public function test_an_admin_can_take_admin_access_away_but_not_their_own(): void
    {
        $admin = $this->makeUser('admin');
        $other = $this->makeUser('admin');

        $this->setRole($admin, $other, 'user')->assertOk();
        $this->setRole($admin, $admin, 'user')->assertStatus(422);

        $this->assertSame('user', $other->fresh()->role);
        $this->assertSame('admin', $admin->fresh()->role);
    }

    public function test_a_normal_user_cannot_change_roles(): void
    {
        $user = $this->makeUser('user');

        $this->setRole($user, $this->makeUser('admin'), 'user')->assertForbidden();
    }
}
