package com.eqms.service.ai;

/**
 * The AI services a provider account can belong to. A named cloud service has a fixed address, so its API key can only ever be sent to that service;
 * only the accounts that are by nature at their own address (Azure resource, self-hosted model, custom gateway) take an address from the person.
 */
public enum AiProviderPreset {
    ANTHROPIC("Anthropic (Claude)", Protocol.ANTHROPIC, "https://api.anthropic.com", Address.FIXED),
    OPENAI("OpenAI", Protocol.OPENAI_COMPATIBLE, "https://api.openai.com/v1", Address.FIXED),
    GOOGLE_GEMINI("Google Gemini", Protocol.OPENAI_COMPATIBLE, "https://generativelanguage.googleapis.com/v1beta/openai", Address.FIXED),
    DEEPSEEK("DeepSeek", Protocol.OPENAI_COMPATIBLE, "https://api.deepseek.com/v1", Address.FIXED),
    MISTRAL("Mistral AI", Protocol.OPENAI_COMPATIBLE, "https://api.mistral.ai/v1", Address.FIXED),
    XAI("xAI (Grok)", Protocol.OPENAI_COMPATIBLE, "https://api.x.ai/v1", Address.FIXED),
    GROQ("Groq", Protocol.OPENAI_COMPATIBLE, "https://api.groq.com/openai/v1", Address.FIXED),
    OPENROUTER("OpenRouter", Protocol.OPENAI_COMPATIBLE, "https://openrouter.ai/api/v1", Address.FIXED),
    TOGETHER("Together AI", Protocol.OPENAI_COMPATIBLE, "https://api.together.xyz/v1", Address.FIXED),
    COHERE("Cohere", Protocol.OPENAI_COMPATIBLE, "https://api.cohere.ai/compatibility/v1", Address.FIXED),
    PERPLEXITY("Perplexity", Protocol.OPENAI_COMPATIBLE, "https://api.perplexity.ai", Address.FIXED),
    QWEN("Alibaba Qwen", Protocol.OPENAI_COMPATIBLE, "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", Address.FIXED),
    MOONSHOT("Moonshot AI (Kimi)", Protocol.OPENAI_COMPATIBLE, "https://api.moonshot.ai/v1", Address.FIXED),
    AZURE_OPENAI("Azure OpenAI", Protocol.OPENAI_COMPATIBLE, "https://YOUR-RESOURCE.openai.azure.com/openai/v1", Address.OWN_PUBLIC),
    SELF_HOSTED("Self-hosted (Ollama, vLLM, LM Studio)", Protocol.OPENAI_COMPATIBLE, "http://host.docker.internal:11434/v1", Address.OWN_INTERNAL),
    CUSTOM("Other (OpenAI compatible)", Protocol.OPENAI_COMPATIBLE, "", Address.OWN_INTERNAL);

    public enum Protocol { OPENAI_COMPATIBLE, ANTHROPIC }

    /** FIXED: the service's own address. OWN_PUBLIC: typed, HTTPS on a public host. OWN_INTERNAL: typed, may be inside the company network. */
    public enum Address { FIXED, OWN_PUBLIC, OWN_INTERNAL }

    private final String label;
    private final Protocol protocol;
    private final String defaultBaseUrl;
    private final Address address;

    AiProviderPreset(String label, Protocol protocol, String defaultBaseUrl, Address address) {
        this.label = label;
        this.protocol = protocol;
        this.defaultBaseUrl = defaultBaseUrl;
        this.address = address;
    }

    public String label() { return label; }
    public Protocol protocol() { return protocol; }
    public String defaultBaseUrl() { return defaultBaseUrl; }
    public Address address() { return address; }
    public boolean addressEditable() { return address != Address.FIXED; }
    /** A model on the company's own server often has no key. */
    public boolean keyRequired() { return address != Address.OWN_INTERNAL; }

    public static AiProviderPreset of(String code) {
        for (AiProviderPreset preset : values()) if (preset.name().equals(code)) return preset;
        throw new IllegalArgumentException("Choose an AI provider from the list");
    }
}
