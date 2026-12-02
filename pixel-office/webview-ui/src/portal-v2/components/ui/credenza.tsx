// typescript ~5.9 / src/portal-v2/components/ui/credenza.tsx / Responsive Dialog/Sheet <-> Vaul Drawer (MIT: redpangilinan/credenza)
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@v2/components/ui/dialog.js';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@v2/components/ui/drawer.js';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@v2/components/ui/sheet.js';
import { useAdaptiveViewport, useVisualViewportOffset } from '@v2/hooks/useAdaptiveViewport.js';
import { cn } from '@v2/lib/utils.js';
import { createContext, type ReactNode, useContext } from 'react';

export type CredenzaMode = 'desktop' | 'mobile';
export type CredenzaDesktopVariant = 'dialog' | 'sheet';

interface CredenzaContextValue {
  mode: CredenzaMode;
  desktopVariant: CredenzaDesktopVariant;
  open: boolean;
  renderInlineForSsr: boolean;
}

const CredenzaContext = createContext<CredenzaContextValue>({
  mode: 'desktop',
  desktopVariant: 'dialog',
  open: false,
  renderInlineForSsr: false,
});

export interface CredenzaProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  desktopVariant?: CredenzaDesktopVariant;
  forceMode?: CredenzaMode;
  renderInlineForSsr?: boolean;
  children: ReactNode;
}

export function Credenza({
  open = false,
  onOpenChange,
  desktopVariant = 'dialog',
  forceMode,
  renderInlineForSsr = false,
  children,
}: CredenzaProps) {
  const { isNarrowModal } = useAdaptiveViewport();
  const mode: CredenzaMode = forceMode ?? (isNarrowModal ? 'mobile' : 'desktop');

  const ctxValue: CredenzaContextValue = {
    mode,
    desktopVariant,
    open,
    renderInlineForSsr,
  };

  if (renderInlineForSsr) {
    if (!open) return null;
    return (
      <CredenzaContext.Provider value={ctxValue}>
        <div data-credenza-mode={mode} data-desktop-variant={desktopVariant}>
          {children}
        </div>
      </CredenzaContext.Provider>
    );
  }

  if (mode === 'mobile') {
    return (
      <CredenzaContext.Provider value={ctxValue}>
        <Drawer open={open} onOpenChange={onOpenChange}>
          {children}
        </Drawer>
      </CredenzaContext.Provider>
    );
  }

  if (desktopVariant === 'sheet') {
    return (
      <CredenzaContext.Provider value={ctxValue}>
        <Sheet open={open} onOpenChange={onOpenChange}>
          {children}
        </Sheet>
      </CredenzaContext.Provider>
    );
  }

  return (
    <CredenzaContext.Provider value={ctxValue}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        {children}
      </Dialog>
    </CredenzaContext.Provider>
  );
}

export function CredenzaTrigger({
  className,
  children,
  asChild,
}: {
  className?: string;
  children: ReactNode;
  asChild?: boolean;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <div className={className}>{children}</div>;
  }
  if (mode === 'mobile') {
    return (
      <DrawerTrigger className={className} asChild={asChild}>
        {children}
      </DrawerTrigger>
    );
  }
  if (desktopVariant === 'sheet') {
    return (
      <SheetTrigger className={className} asChild={asChild}>
        {children}
      </SheetTrigger>
    );
  }
  return (
    <DialogTrigger className={className} asChild={asChild}>
      {children}
    </DialogTrigger>
  );
}

export function CredenzaClose({
  className,
  children,
  asChild,
}: {
  className?: string;
  children: ReactNode;
  asChild?: boolean;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <div className={className}>{children}</div>;
  }
  if (mode === 'mobile') {
    return (
      <DrawerClose className={className} asChild={asChild}>
        {children}
      </DrawerClose>
    );
  }
  if (desktopVariant === 'sheet') {
    return (
      <SheetClose className={className} asChild={asChild}>
        {children}
      </SheetClose>
    );
  }
  return (
    <DialogClose className={className} asChild={asChild}>
      {children}
    </DialogClose>
  );
}

export function CredenzaContent({
  className,
  children,
  showCloseButton = true,
  'data-testid': dataTestId,
}: {
  className?: string;
  children: ReactNode;
  showCloseButton?: boolean;
  'data-testid'?: string;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  const keyboardOffset = useVisualViewportOffset();

  if (renderInlineForSsr) {
    return (
      <div
        data-testid={dataTestId}
        data-credenza-mode={mode}
        data-slot={mode === 'mobile' ? 'drawer-content' : 'dialog-content'}
        className={className}
      >
        {mode === 'mobile' ? <DrawerHandle /> : null}
        {children}
      </div>
    );
  }

  if (mode === 'mobile') {
    return (
      <DrawerContent
        data-testid={dataTestId}
        data-credenza-mode="mobile"
        className={cn('max-h-[90dvh]', className)}
        style={keyboardOffset > 0 ? { paddingBottom: keyboardOffset } : undefined}
      >
        {children}
      </DrawerContent>
    );
  }

  if (desktopVariant === 'sheet') {
    return (
      <SheetContent
        side="right"
        data-testid={dataTestId}
        data-credenza-mode="desktop"
        className={cn('flex flex-col overflow-y-auto sm:max-w-lg', className)}
      >
        {children}
      </SheetContent>
    );
  }

  return (
    <DialogContent
      data-testid={dataTestId}
      data-credenza-mode="desktop"
      showCloseButton={showCloseButton}
      className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-xl', className)}
    >
      {children}
    </DialogContent>
  );
}

export function CredenzaHeader({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <div className={cn('flex flex-col gap-1', className)}>{children}</div>;
  }
  if (mode === 'mobile') {
    return <DrawerHeader className={className}>{children}</DrawerHeader>;
  }
  if (desktopVariant === 'sheet') {
    return <SheetHeader className={className}>{children}</SheetHeader>;
  }
  return <DialogHeader className={className}>{children}</DialogHeader>;
}

export function CredenzaTitle({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <h2 className={cn('text-base font-semibold', className)}>{children}</h2>;
  }
  if (mode === 'mobile') {
    return <DrawerTitle className={className}>{children}</DrawerTitle>;
  }
  if (desktopVariant === 'sheet') {
    return <SheetTitle className={className}>{children}</SheetTitle>;
  }
  return <DialogTitle className={className}>{children}</DialogTitle>;
}

export function CredenzaDescription({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <p className={cn('text-xs text-muted-foreground', className)}>{children}</p>;
  }
  if (mode === 'mobile') {
    return <DrawerDescription className={className}>{children}</DrawerDescription>;
  }
  if (desktopVariant === 'sheet') {
    return <SheetDescription className={className}>{children}</SheetDescription>;
  }
  return <DialogDescription className={className}>{children}</DialogDescription>;
}

export function CredenzaBody({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { mode } = useContext(CredenzaContext);
  return (
    <div
      data-slot="credenza-body"
      className={cn(
        'flex-1 overflow-y-auto',
        mode === 'mobile' ? 'px-4 py-2.5' : 'py-1',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CredenzaFooter({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { mode, desktopVariant, renderInlineForSsr } = useContext(CredenzaContext);
  if (renderInlineForSsr) {
    return <div className={cn('flex items-center gap-2', className)}>{children}</div>;
  }
  if (mode === 'mobile') {
    return <DrawerFooter className={className}>{children}</DrawerFooter>;
  }
  if (desktopVariant === 'sheet') {
    return <SheetFooter className={className}>{children}</SheetFooter>;
  }
  return <DialogFooter className={className}>{children}</DialogFooter>;
}
