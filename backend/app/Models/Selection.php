<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Selection extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'selections';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id', 'board_id',
        'id', 'name', 'color', 'icon', 'task_ids', 'position',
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
            'task_ids' => 'array',
        ];
    }
}
