from app.ai.providers.base import LLMProvider
from app.core.config import Settings
from app.core.exceptions import ProviderNotConfiguredError


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Instantiate the configured LLM provider adapter.

    Gemini integration is deferred to Phase 3; fail explicitly until implemented.
    """
    provider_name = settings.llm_provider.strip().lower()
    raise ProviderNotConfiguredError(provider_name=provider_name)
