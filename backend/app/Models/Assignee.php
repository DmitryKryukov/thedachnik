<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Assignee extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'assignees';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id',
        'board_id',
        'id', 'name', 'color', 'separator', 'avatar', 'archived', 'position',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'separator' => 'boolean',
            'archived' => 'boolean',
        ];
    }
}
