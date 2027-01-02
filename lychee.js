function main(config) {
  "use strict";

  // 自定义直连及代理域名（按需填写，例如 "example.com"）
  const directDomains = [];
  const proxyDomains = [];

  // 读取原订阅节点
  const nodes = Array.isArray(config.proxies)
    ? config.proxies : [];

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

  // 创建唯一的黑名单代理组，避免与节点名称冲突
  const usedNames = new Set(
    nodes.map(node => node && node.name)
  );

  let policy = "黑名单代理";

  for (let i = 2; usedNames.has(policy); i++) {
    policy = "黑名单代理-" + i;
  }

  const group = {
    name: policy,
    type: "select",
    "empty-fallback": "REJECT"
  };

  if (nodeNames.length) group.proxies = nodeNames;
  if (providers.length) group.use = providers;

  // 覆盖原订阅的所有分组，只保留这一个代理组
  config["proxy-groups"] = [group];

  // MetaCubeX MRS 规则集
  const base =
    "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/";

  const provider = (kind, region) => ({
    type: "http",
    behavior: kind === "geoip" ? "ipcidr" : "domain",
    format: "mrs",
    interval: 86400,
    path: "./ruleset/blacklist-" + kind + "-" + region + ".mrs",
    url: base + kind + "/" + region + ".mrs",
    proxy: policy
  });

  // 覆盖原订阅的 rule-providers，防止旧规则集引用已删除的分组导致报错
  config["rule-providers"] = {
    bl_private_domain: provider("geosite", "private"),
    bl_private_ip: provider("geoip", "private"),
    bl_cn_domain: provider("geosite", "cn"),
    bl_gfw_domain: provider("geosite", "gfw"),
    bl_foreign_domain: provider("geosite", "geolocation-!cn"),
    bl_telegram_ip: provider("geoip", "telegram")
  };

  // 黑名单分流规则：命中黑名单走代理，未命中一律直连
  config.rules = [
    ...proxyDomains.map(domain =>
      "DOMAIN-SUFFIX," + domain + "," + policy
    ),

    ...directDomains.map(domain =>
      "DOMAIN-SUFFIX," + domain + ",DIRECT"
    ),

    "RULE-SET,bl_private_domain,DIRECT",
    "RULE-SET,bl_private_ip,DIRECT,no-resolve",
    "RULE-SET,bl_cn_domain,DIRECT",
    "RULE-SET,bl_gfw_domain," + policy,
    "RULE-SET,bl_foreign_domain," + policy,
    "RULE-SET,bl_telegram_ip," + policy + ",no-resolve",
    "MATCH,DIRECT"
  ];

  config.mode = "rule";

  return config;
}
