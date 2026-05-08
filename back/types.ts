// Types matching the real Composio API response

export type RawTool = {
  slug: string;
  name: string;
  description: string;
  inputParameters: {
    type: string;
    properties: Record<string, InputParam>;
    required?: string[];
    [k: string]: any;
  };
  outputParameters?: {
    type: string;
    properties?: Record<string, any>;
    [k: string]: any;
  };
  tags?: string[];
  toolkit: { slug: string; name: string; logo: string };
  [k: string]: any;
};

export type InputParam = {
  type: string;
  description: string;
  title?: string;
  enum?: string[];
  items?: any;
  examples?: any[];
  minimum?: number;
  [k: string]: any;
};

export type Edge = {
  from: string;
  to: string;
  param: string;
  confidence: "high" | "medium" | "low";
  reason: string;
};
