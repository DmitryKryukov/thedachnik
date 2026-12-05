<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class LoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<string>|string> */
    public function rules(): array
    {
        // Код-пароль — произвольный текст без ограничения формата: старые
        // 6-значные коды остаются валидными (сверка идёт по bcrypt-хэшу).
        return [
            'name' => ['required', 'string', 'max:191'],
            'code' => ['required', 'string', 'max:191'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'name.required' => 'name_required',
            'name.string' => 'name_required',
            'name.max' => 'name_too_long',
            'code.required' => 'code_required',
            'code.string' => 'code_invalid',
            'code.max' => 'code_too_long',
        ];
    }
}
