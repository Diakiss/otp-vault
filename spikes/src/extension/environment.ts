/** Identification du navigateur hôte (Chrome, Brave, Edge…) pour attribuer chaque rapport. */
import type { EnvironmentInfo } from '../shared/report-types.ts';

interface BrandVersion {
  readonly brand: string;
  readonly version: string;
}

interface UserAgentDataLike {
  readonly brands: readonly BrandVersion[];
  readonly platform: string;
  getHighEntropyValues(hints: readonly string[]): Promise<{ readonly fullVersionList?: readonly BrandVersion[] }>;
}

function isBrandList(value: unknown): value is readonly BrandVersion[] {
  return Array.isArray(value) && value.every((item: unknown) =>
    typeof item === 'object' && item !== null
    && typeof Reflect.get(item, 'brand') === 'string'
    && typeof Reflect.get(item, 'version') === 'string');
}

function isUserAgentData(value: unknown): value is UserAgentDataLike {
  return typeof value === 'object' && value !== null
    && isBrandList(Reflect.get(value, 'brands'))
    && typeof Reflect.get(value, 'platform') === 'string'
    && typeof Reflect.get(value, 'getHighEntropyValues') === 'function';
}

const format = (items: readonly BrandVersion[]): string[] => items.map(({ brand, version }) => `${brand} ${version}`);

export async function collectEnvironment(): Promise<EnvironmentInfo> {
  const data: unknown = Reflect.get(navigator, 'userAgentData');
  let brands: string[] = [];
  let fullVersionList: string[] = [];
  let platform = 'inconnue';
  if (isUserAgentData(data)) {
    brands = format(data.brands);
    platform = data.platform;
    const high = await data.getHighEntropyValues(['fullVersionList']);
    fullVersionList = isBrandList(high.fullVersionList) ? format(high.fullVersionList) : [];
  }
  return {
    userAgent: navigator.userAgent,
    brands,
    fullVersionList,
    platform,
    isBrave: typeof Reflect.get(navigator, 'brave') === 'object',
    extensionId: chrome.runtime.id,
  };
}
