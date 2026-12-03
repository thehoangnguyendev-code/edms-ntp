([root, names]) => {
  const samples = ["Nguyễn Văn An", "Trần Thị Bình", "Lê Minh Châu", "Phạm Thu Dung", "Hoàng Gia Huy"];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let t = node.nodeValue;
    if (!t || !t.trim()) continue;
    const before = t;
    for (let i = 0; i < names.length; i++) if (t.includes(names[i])) t = t.split(names[i]).join(samples[i % samples.length]);
    t = t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "nguoidung@example.com");
    if (t !== before) { node.nodeValue = t; n++; }
  }
  return n;
}
