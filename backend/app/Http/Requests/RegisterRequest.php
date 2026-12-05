<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class RegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<string>|string> */
    public function rules(): array
    {
        // Код-пароль — произвольный текст: формат 6 цифр остался у старых
        // аккаунтов и продолжает работать (хэширование не изменилось).
        return [
            'name' => ['required', 'string', 'max:191'],
            'code' => ['required', 'string', 'max:191'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        // Сообщения — коды для перевода на фронтенде.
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
