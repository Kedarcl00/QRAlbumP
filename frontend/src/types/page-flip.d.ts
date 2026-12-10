declare module 'page-flip' {
  export class PageFlip {
    constructor(htmlElement: HTMLElement, setting: Record<string, unknown>);
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    turnToPage(pageNum: number): void;
    getPageCount(): number;
    getCurrentPageIndex(): number;
    on(eventName: string, callback: (e: { data: number }) => void): void;
    destroy(): void;
  }
}
