<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory;

    // next_board_number не входит в fillable: счётчик ключей правится только
    // напрямую (BoardSerializer), никогда из пользовательского ввода.
    protected $fillable = ['name', 'password'];

    protected $hidden = ['password', 'remember_token'];

    /**
     * Поиск по имени без учёта регистра. Сравнение — в PHP: SQL lower()
     * на SQLite не берёт кириллицу, а на MySQL семантика lower зависит
     * от collation; таблица пользователей маленькая, поэтому сканируем
     * приложением для одинакового поведения на любой БД.
     */
    public static function findByNameCi(string $name): ?self
    {
        $needle = mb_strtolower($name);

        return static::query()->get()->first(
            fn (self $user) => mb_strtolower($user->name) === $needle,
        );
    }

    public static function nameTakenCi(string $name): bool
    {
        return static::findByNameCi($name) !== null;
    }

    /** @return HasMany<Track> */
    public function tracks(): HasMany
    {
        return $this->hasMany(Track::class);
    }

    /** @return HasMany<Task> */
    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    /** @return HasMany<Tag> */
    public function tags(): HasMany
    {
        return $this->hasMany(Tag::class);
    }

    /** @return HasMany<Type> */
    public function types(): HasMany
    {
        return $this->hasMany(Type::class);
    }

    /** @return HasMany<Assignee> */
    public function assignees(): HasMany
    {
        return $this->hasMany(Assignee::class);
    }

    /** @return HasMany<Board> */
    public function boards(): HasMany
    {
        return $this->hasMany(Board::class);
    }

    /** @return HasMany<Selection> */
    public function selections(): HasMany
    {
        return $this->hasMany(Selection::class);
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'next_board_number' => 'integer',
        ];
    }
}
