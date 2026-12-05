<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Board extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'boards';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id',
        'id', 'name', 'color', 'icon', 'position',
        // Ключи deep links: сервер назначает и сохраняет их сам (BoardSerializer).
        'code', 'number', 'next_task_number',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'number' => 'integer',
            'next_task_number' => 'integer',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
