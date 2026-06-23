const signatureItems = [
  {
    id: "cross-platform-runtime",
    title: "一套代码多平台运行",
    label: "标志性成果",
    description: "同一条 Shell 命令同步下发到多类加速卡环境的演示平台",
    accent: "indigo",
    href: "./platform.html",
  },
  {
    id: "pd-separation",
    title: "PD 分离",
    label: "标志性成果",
    description: "面向推理服务架构的 Prefill 与 Decode 分离演示",
    accent: "teal",
    href: "./pd.html",
  },
  {
    id: "heterogeneous-mixed-training",
    title: "异构混训",
    label: "标志性成果",
    description: "跨异构算力资源的混合训练能力演示",
    accent: "amber",
  },
];

const indicatorGroups = [
  { topic: "课题 1", items: ["1.1", "1.2"] },
  { topic: "课题 2", items: ["2.1", "2.2", "2.3"] },
  { topic: "课题 3", items: ["3.1", "3.2"] },
  { topic: "课题 4", items: ["4.1", "4.2", "4.3", "4.4", "4.5"] },
  { topic: "课题 5", items: ["5.1"] },
];

const highlightItems = Array.from({ length: 5 }, (_, topicIndex) =>
  Array.from({ length: 2 }, (_, itemIndex) => ({
    id: `topic-${topicIndex + 1}-highlight-${itemIndex + 1}`,
    title: `课题${topicIndex + 1}亮点成果${itemIndex + 1}`,
    label: `课题 ${topicIndex + 1}`,
    description: "与研究内容高度相关的亮点性成果演示",
    accent: itemIndex === 0 ? "rose" : "indigo",
  })),
).flat();

const indicatorItems = indicatorGroups.flatMap((group) =>
  group.items.map((indicator) => ({
    id: `indicator-${indicator.replace(".", "-")}`,
    title: `指标 ${indicator}`,
    label: group.topic,
    description: `${group.topic} 指标 ${indicator} 覆盖情况演示`,
    accent: "slate",
  })),
);

const allItems = [
  ...signatureItems,
  ...indicatorItems,
  ...highlightItems,
];

const byId = new Map(allItems.map((item) => [item.id, item]));

function demoHref(item) {
  if (item.href) return item.href;
  return `./demo.html?id=${encodeURIComponent(item.id)}`;
}

function makeButton(item, variant = "") {
  const link = document.createElement("a");
  link.className = `demo-button ${variant} accent-${item.accent}`;
  link.href = demoHref(item);
  link.innerHTML = `
    <span class="button-icon" aria-hidden="true"></span>
    <span class="button-text">
      <span class="button-label">${item.label}</span>
      <strong>${item.title}</strong>
      <small>${item.description}</small>
    </span>
  `;
  return link;
}

function renderHome() {
  const signatureGrid = document.querySelector("#signatureGrid");
  const indicatorGrid = document.querySelector("#indicatorGrid");
  const highlightGrid = document.querySelector("#highlightGrid");
  const entryCount = document.querySelector("#entryCount");

  if (entryCount) {
    entryCount.textContent = `${allItems.length} 个`;
  }

  if (signatureGrid) {
    signatureItems.forEach((item) => signatureGrid.appendChild(makeButton(item, "large")));
  }

  if (indicatorGrid) {
    indicatorGroups.forEach((group) => {
      const block = document.createElement("section");
      block.className = "indicator-block";
      block.innerHTML = `<h4>${group.topic}</h4><div class="indicator-buttons"></div>`;
      const buttonWrap = block.querySelector(".indicator-buttons");
      group.items.forEach((indicator) => {
        const item = byId.get(`indicator-${indicator.replace(".", "-")}`);
        buttonWrap.appendChild(makeButton(item, "compact"));
      });
      indicatorGrid.appendChild(block);
    });
  }

  if (highlightGrid) {
    highlightItems.forEach((item) => highlightGrid.appendChild(makeButton(item)));
  }
}

function renderDetail() {
  const detailTitle = document.querySelector("#demoTitle");
  if (!detailTitle) return;

  const params = new URLSearchParams(window.location.search);
  const item = byId.get(params.get("id")) || allItems[0];
  const category = document.querySelector("#demoCategory");
  const description = document.querySelector("#demoDescription");

  document.title = `${item.title} | 演示页面`;
  detailTitle.textContent = item.title;
  category.textContent = item.label;
  description.textContent = item.description;
}

renderHome();
renderDetail();
