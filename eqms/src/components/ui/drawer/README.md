# Drawer

The one drawer of the application, based on the Training floating-panel design.
Import `Drawer`, `DrawerProps`, and `DrawerHandle` from `@/components/ui/drawer`.

- Desktop (768px+): 500px floating panel, 16px viewport inset, rounded corners and shadow.
- Mobile: bottom sheet (88dvh, or as high as its content with `autoHeight`), safe-area padding, drag handle and keyboard resizing.
- `mobileOnly` for panels that exist only below 768px; `ariaLabel` when the title alone is not enough as a name.
- The body content appears from top to bottom, also data that arrives later, until the person clicks or types in it.
- Common header, optional description/badge/icon, scrollable body and optional fixed footer.
- Portal, Escape/backdrop dismissal, focus trap/restore, stacked scroll locks and reduced motion.

```tsx
const drawer = useRef<DrawerHandle>(null);
return <Drawer
  ref={drawer}
  open={open}
  title="Record details"
  subtitle="Record type"
  onClose={() => setOpen(false)}
  footer={<Button variant="outline" size="sm" onClick={() => drawer.current?.close()}>Close</Button>}
>
  {content}
</Drawer>;
```

`open` defaults to true for existing conditionally mounted drawers. A user dismissal
animates out first, then calls `onClose` once. An external `open=false` does not call
`onClose`; it calls `onExited` when the exit finishes. Use `onExited` when opening a
second modal after closing the drawer.

`FilterDrawer` and the two Knowledge sheets are built on this component. Do not build another drawer or bottom sheet.
The navigation sidebars, modals and dropdowns are separate components.
