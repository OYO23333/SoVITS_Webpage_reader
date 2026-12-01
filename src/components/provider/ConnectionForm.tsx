import type { ProviderConfig } from "@/types/provider";

export function ConnectionForm({
  provider,
  onChange,
}: {
  provider: ProviderConfig;
  onChange: (provider: ProviderConfig) => void;
}) {
  return (
    <label>
      服务地址
      <input
        value={provider.baseUrl}
        onChange={(event) => onChange({ ...provider, baseUrl: event.target.value })}
      />
    </label>
  );
}
