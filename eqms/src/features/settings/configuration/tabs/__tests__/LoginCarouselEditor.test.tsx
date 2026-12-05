import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
const video = vi.hoisted(() => ({ upload: vi.fn(), read: vi.fn(), frame: vi.fn() }));
vi.mock("@/api/branding", async (importOriginal) => ({ ...(await importOriginal<object>()), uploadSlideVideo: video.upload, adminSlideVideo: video.read }));
vi.mock("@/features/settings/configuration/tabs/readSlideImage", async (importOriginal) => ({ ...(await importOriginal<object>()), readVideoFirstFrame: video.frame }));

import { LoginCarouselEditor } from "@/features/settings/configuration/tabs/LoginCarouselEditor";

afterEach(() => cleanup());
// the animated slider (Animate UI) asks the browser whether motion should be reduced
beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const slide = (n: number) => ({ title: `Title ${n}`, subtitle: `Subtitle ${n}`, image: `data:image/png;base64,A${n}` });

it("starts empty: tells the administrator the product preview is shown and sets no speed", () => {
  render(<LoginCarouselEditor value={null} onChange={vi.fn()} />);

  expect(screen.getByText(/No slides yet/)).toBeTruthy();
  expect(screen.getByText("Add a second slide to set the speed.")).toBeTruthy();
  expect((screen.getByRole("slider", { name: "Time per slide" }) as HTMLInputElement).disabled).toBe(true);
});

it("edits the title and subtitle of one slide without touching the others", () => {
  const onChange = vi.fn();
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(2)] }} onChange={onChange} />);

  // each slide shows one language at a time, English first
  fireEvent.change(screen.getAllByLabelText("Title")[1], { target: { value: "New headline" } });

  expect(onChange).toHaveBeenCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), { ...slide(2), title: "New headline" }] });

  fireEvent.change(screen.getAllByLabelText("Subtitle")[0], { target: { value: "New line" } });
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [{ ...slide(1), subtitle: "New line" }, slide(2)] });

  // the Vietnamese texts of slide 1, after choosing its Vietnamese tab
  fireEvent.click(screen.getAllByRole("tab", { name: /Tiếng Việt/ })[0]);
  fireEvent.change(screen.getAllByLabelText("Title")[0], { target: { value: "Tiêu đề" } });
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [{ ...slide(1), titleVi: "Tiêu đề" }, slide(2)] });
  fireEvent.click(screen.getAllByRole("tab", { name: /Tiếng Việt/ })[1]);
  fireEvent.change(screen.getAllByLabelText("Label")[1], { target: { value: "Kiểm soát Tài liệu" } });
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), { ...slide(2), labelVi: "Kiểm soát Tài liệu" }] });
});

it("sets the speed, moves a slide and removes one; removing the last slide clears the whole setting", () => {
  const onChange = vi.fn();
  const { rerender } = render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(2)] }} onChange={onChange} />);

  fireEvent.change(screen.getByRole("slider", { name: "Time per slide" }), { target: { value: "12" } });
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 12, transition: "KEN_BURNS", slides: [slide(1), slide(2)] });

  fireEvent.click(screen.getByRole("button", { name: "Move slide 1 down" }));
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(2), slide(1)] });
  expect((screen.getByRole("button", { name: "Move slide 1 up" }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getAllByRole("button", { name: /Remove/ })[0]);
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(2)] });

  rerender(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1)] }} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("does not allow more than six slides", () => {
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [1, 2, 3, 4, 5, 6].map(slide) }} onChange={vi.fn()} />);

  expect((screen.getByRole("button", { name: /Add slide/ }) as HTMLButtonElement).disabled).toBe(true);
});

it("keeps each slide's text with its picture when the order is changed with the arrows", () => {
  const onChange = vi.fn();
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(2), slide(3)] }} onChange={onChange} />);

  fireEvent.click(screen.getByRole("button", { name: "Move slide 3 up" }));

  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(3), slide(2)] });
});

it("draws the sign-in screen with the slides as they are now, and offers a handle to drag each slide when there are several", () => {
  const { rerender } = render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1)] }} onChange={vi.fn()} />);

  expect(screen.getByRole("img", { name: /Preview of the sign-in screen/ })).toBeTruthy();
  expect(screen.getAllByText("Title 1").length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /Drag slide/ })).toBeNull();

  rerender(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(2)] }} onChange={vi.fn()} />);
  expect(screen.getAllByRole("button", { name: /Drag slide \d to change its place/ })).toHaveLength(2);
});

it("shows the product preview in the preview while there are no slides", () => {
  render(<LoginCarouselEditor value={null} onChange={vi.fn()} />);

  expect(screen.getByRole("img", { name: /Preview of the sign-in screen/ })).toBeTruthy();
  expect(screen.getByText("Keep your quality processes under control.")).toBeTruthy();
});

it("opens and closes each slide like a question of a test, and closes or opens them all at once", async () => {
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "KEN_BURNS", slides: [slide(1), slide(2)] }} onChange={vi.fn()} />);
  const header = screen.getByRole("button", { name: /^Slide 1/ });
  expect(header.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(header);
  expect(header.getAttribute("aria-expanded")).toBe("false");
  // closed, the header shows the title of the slide
  expect(screen.getByRole("button", { name: /^Slide 1.*Title 1/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
  expect(screen.getByRole("button", { name: /^Slide 2/ }).getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
  expect(screen.getByRole("button", { name: /^Slide 1/ }).getAttribute("aria-expanded")).toBe("true");
});

it("adds a video slide: the server optimizes the video and its first frame becomes the picture of the slide", async () => {
  URL.createObjectURL = (() => "blob:x") as typeof URL.createObjectURL;
  video.upload.mockResolvedValue("44444444-4444-4444-8444-444444444444");
  video.read.mockResolvedValue(new Blob(["v"], { type: "video/mp4" }));
  video.frame.mockResolvedValue("data:image/jpeg;base64,FRAME");
  const onChange = vi.fn();
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "FADE", slides: [slide(1)] }} onChange={onChange} />);

  const file = new File(["x"], "intro.mov", { type: "video/quicktime" });
  fireEvent.change(screen.getByLabelText("Slide video"), { target: { files: [file] } });

  await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(video.upload).toHaveBeenCalledWith(file);
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "FADE", slides: [slide(1), { title: "", subtitle: "", image: "data:image/jpeg;base64,FRAME", video: "44444444-4444-4444-8444-444444444444" }] });
});

it("refuses a file that is not a video before sending it", () => {
  video.upload.mockReset();
  render(<LoginCarouselEditor value={null} onChange={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Slide video"), { target: { files: [new File(["x"], "notes.txt", { type: "text/plain" })] } });
  expect(video.upload).not.toHaveBeenCalled();
});

it("a video slide offers to change or remove its video, and removing it keeps the first frame as the picture", () => {
  const onChange = vi.fn();
  render(<LoginCarouselEditor value={{ intervalSeconds: 6, transition: "FADE", slides: [{ ...slide(1), video: "44444444-4444-4444-8444-444444444444" }] }} onChange={onChange} />);
  expect(screen.getByRole("button", { name: /Change video/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Change picture/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Remove video/ }));
  expect(onChange).toHaveBeenLastCalledWith({ intervalSeconds: 6, transition: "FADE", slides: [{ ...slide(1), video: undefined }] });
});
