<?php

namespace App\Services\Mcp;

/**
 * @internal Метод протокола не поддерживается этим сервером (JSON-RPC -32601).
 */
class MethodNotFound extends \RuntimeException
{
    public function __construct(public readonly string $method)
    {
        parent::__construct("Method not found: $method");
    }
}
