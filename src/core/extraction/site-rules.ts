// 预留：第二阶段保存站点选择器和排除规则。
export interface SiteRule {
  id: string;
  hostPattern: string;
  contentSelector?: string;
  excludeSelectors: string[];
  enabled: boolean;
  priority: number;
}
