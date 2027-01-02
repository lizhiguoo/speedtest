function main(config) {
  "use strict";

  // 自定义直连及代理域名
  const directDomains = [];
  const proxyDomains = [];

  // 读取原订阅节点
  const nodes = Array.isArray(config.proxies)
    ? config.proxies : [];

  const groups = Array.isArray(config["proxy-groups"])
    ? config["proxy-groups"] : [];

  const providers = Object.keys(
    config["proxy-providers"] || {}
  );

  const reserved = [
    "DIRECT", "REJECT", "REJECT-DROP",
    "PASS", "COMPATIBLE"
  ];

  const nodeNames = [...new Set(nodes
    .filter(node =>
      node &&
      typeof node.name === "string" &&
      !reserved.includes(node.name.toUpperCase()) &&
      !["direct", "reject", "pass", "dns"]
        .includes(String(node.type).toLowerCase())
    )
    .map(node => node.name))];

  if (nodeNames.length === 0 && providers.length === 0) {
    throw new Error("订阅中没有可用的代理节点或代理集合");
  }

  // 创建白名单代理组，避免名称冲突
  const usedNames = new Set([
    ...nodes.map(node => node && node.name),
    ...groups.map(group => group.name)
  ]);

  let policy = "白名单代理";

  for (let i = 2; usedNames.has(policy); i++) {
    policy = "白名单代理-" + i;
  }

  const group = {
    name: policy,
    type: "select",
    "empty-fallback": "REJECT"
  };

  if (nodeNames.length) group.proxies = nodeNames;
  if (providers.length) group.use = providers;

  config["proxy-groups"] = [group, ...groups];

  // MetaCubeX MRS 规则集
  const base =
    "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/";

  const provider = (kind, region) => ({
    type: "http",
    behavior: kind === "geoip" ? "ipcidr" : "domain",
    format: "mrs",
    interval: 86400,
    path: "./ruleset/whitelist-" + kind + "-" + region + ".mrs",
    url: base + kind + "/" + region + ".mrs",
    proxy: policy
  });

  config["rule-providers"] = {
    ...(config["rule-providers"] || {}),

    wl_private_domain: provider("geosite", "private"),
    wl_private_ip: provider("geoip", "private"),
    wl_cn_domain: provider("geosite", "cn"),
    wl_foreign_domain: provider("geosite", "geolocation-!cn"),
    wl_cn_ip: provider("geoip", "cn")
  };

  // 白名单分流规则
  config.rules = [
    ...proxyDomains.map(domain =>
      "DOMAIN-SUFFIX," + domain + "," + policy
    ),

    ...directDomains.map(domain =>
      "DOMAIN-SUFFIX," + domain + ",DIRECT"
    ),

    "RULE-SET,wl_private_domain,DIRECT",
    "RULE-SET,wl_private_ip,DIRECT,no-resolve",
    "RULE-SET,wl_cn_domain,DIRECT",
    "RULE-SET,wl_foreign_domain," + policy,
    "RULE-SET,wl_cn_ip,DIRECT",
    "MATCH," + policy
  ];

  config.mode = "rule";

  return config;
}
