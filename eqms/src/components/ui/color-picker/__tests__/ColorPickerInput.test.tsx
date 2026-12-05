import React from 'react';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ColorPickerInput } from '@/components/ui/color-picker/ColorPickerInput';

beforeAll(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any;
});
afterEach(cleanup);

describe('Be UI ColorPickerInput adapter', () => {
  it('opens only on click and respects disabled', () => {
    const onChange = vi.fn();
    const view = render(<ColorPickerInput value="#123456" onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Color Picker' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    view.rerender(<ColorPickerInput value="#123456" onChange={onChange} />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Color Picker' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Color Picker' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('dialog').style.maxHeight).toBe('');
    expect(screen.getByRole('dialog').style.overflowY).toBe('');
    expect(screen.getByRole('dialog').style.borderRadius).toBe('');
    expect(screen.getByRole('button', { name: 'Color Picker' })).toHaveAttribute('data-color-picker-trigger');
    expect(screen.getByRole('button', { name: 'Blue' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Hue' })).toBeInTheDocument();
  });
  it('keeps emitted values opaque uppercase HEX and rejects invalid drafts', () => {
    const onChange = vi.fn();
    render(<ColorPickerInput value="#123456" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Color Picker' }));
    const input = screen.getByRole('textbox', { name: 'Hex color' });
    fireEvent.change(input, { target: { value: 'aabbcc' } });
    expect(onChange).toHaveBeenLastCalledWith('#AABBCC');
    onChange.mockClear();
    fireEvent.change(input, { target: { value: 'invalid' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('slider', { name: 'Opacity' })).toBeNull();
  });
  it('renders only Be UI controls and closes on Escape without reaching the parent', () => {
    const onChange = vi.fn(); const parentEscape = vi.fn();
    render(<div onKeyDown={parentEscape}><ColorPickerInput value="#123456" onChange={onChange} /></div>);
    const trigger = screen.getByRole('button', { name: 'Color Picker' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Hex color' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(parentEscape).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(screen.queryByText('Theme color')).toBeNull();
    expect(screen.queryByText('My color')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Add' })).toBeNull();
    expect(document.querySelector('input[type="color"]')).toBeNull();
    expect(screen.getByRole('slider', { name: 'Hue' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Hex color' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
    expect(onChange).toHaveBeenLastCalledWith('#3478F6');
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('follows external resets and closes if permissions disable an open picker', () => {
    const onChange = vi.fn();
    const view = render(<ColorPickerInput value="#123456" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Color Picker' }));
    view.rerender(<ColorPickerInput value="#ABCDEF" onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'Hex color' })).toHaveValue('ABCDEF');
    expect(onChange).not.toHaveBeenCalled();
    view.rerender(<ColorPickerInput value="#ABCDEF" onChange={onChange} disabled />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('converts RGB editing to the same opaque HEX callback', () => {
    const onChange = vi.fn();
    render(<ColorPickerInput value="#123456" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Color Picker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Format HEX, switch to RGB' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Red' }), { target: { value: '255' } });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Red' }));
    expect(onChange).toHaveBeenLastCalledWith('#FF3456');
  });

});

