export interface ActivityItem {
  id: string;
  title: string;
  timeAgo: string;
  badge: {
    label: string;
    variant: "cyan" | "indigo" | "rose" | "slate";
  };
  details: {
    type: string;
    source: string;
  };
}

export interface ResourceLink {
  id: string;
  title: string;
  description: string;
  url: string;
  iconName: "shield" | "building" | "id-card" | "file-check";
}

export interface WorkflowStage {
  id: string;
  statusLabel: string;
  statusBadgeVariant: "amber" | "cyan" | "indigo" | "emerald";
  title: string;
  titleHighlight?: string;
  subtitle: string;
  item1: string;
  item2: string;
}
