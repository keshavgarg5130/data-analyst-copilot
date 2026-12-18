from app.ai.providers.base import LLMProvider
from app.core.config import Settings
from app.core.exceptions import ProviderNotConfiguredError


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Instantiate the configured LLM provider adapter, failing explicitly if unavailable."""
    provider_name = settings.llm_provider.strip().lower()
    if provider_name == "gemini" and settings.gemini_key_configured:
        from app.ai.providers.gemini import GeminiProvider

        return GeminiProvider(
            api_key=(settings.gemini_api_key or "").strip(),
            model=settings.gemini_model,
            max_retries=settings.llm_max_retries,
            backoff_seconds=settings.llm_retry_backoff_seconds,
        )
    raise ProviderNotConfiguredError(provider_name=provider_name)
