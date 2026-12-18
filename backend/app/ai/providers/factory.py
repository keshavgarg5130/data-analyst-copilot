from app.ai.providers.base import LLMProvider
from app.ai.providers.gemini import GeminiProvider
from app.core.config import Settings
from app.core.exceptions import ProviderNotConfiguredError


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Instantiate the configured backend LLM provider adapter."""
    provider_name = settings.llm_provider.strip().lower()
    if provider_name == "gemini":
        api_key = (settings.gemini_api_key or "").strip()
        if not api_key:
            raise ProviderNotConfiguredError(
                provider_name,
                message="Gemini is not configured. Set GEMINI_API_KEY on the backend.",
            )
        return GeminiProvider(settings)
    raise ProviderNotConfiguredError(
        provider_name,
        message=f"Unsupported LLM provider '{provider_name}'.",
    )
