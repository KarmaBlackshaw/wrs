import type { Page } from "@playwright/test";

type TPrintProbe = { blobTypes: string[]; blobSizes: number[]; printCalls: number };

declare global {
  interface Window {
    printProbe: TPrintProbe;
  }
}

export async function watchPrint(page: Page) {
  await page.addInitScript(() => {
    const probe: TPrintProbe = { blobTypes: [], blobSizes: [], printCalls: 0 };

    window.printProbe = probe;

    URL.createObjectURL = (source) => {
      if (source instanceof Blob) {
        probe.blobTypes.push(source.type);
        probe.blobSizes.push(source.size);
      }

      return "about:blank";
    };

    const { get } = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow") ?? {};

    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      get() {
        const frameWindow = get?.call(this);

        if (frameWindow != null) {
          frameWindow.print = () => {
            probe.printCalls += 1;
          };
        }

        return frameWindow;
      },
    });
  });
}

export function readPrintProbe(page: Page) {
  return page.evaluate(() => window.printProbe);
}
