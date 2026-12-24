<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** Module 4: the answers of one readiness check. The score is computed in the browser, not stored. */
class ReadinessCheck extends Model
{
    use HasUuids;

    protected $table = 'readiness_checks';

    protected $primaryKey = 'check_id';

    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['user_id', 'role', 'ratings', 'assessed_at'];

    protected function casts(): array
    {
        return [
            'ratings' => 'array',
            'assessed_at' => 'datetime',
        ];
    }
}
