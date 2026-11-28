import type { Meta, StoryObj } from '@storybook/react';
import { Btn } from '../components/ui/index';

const meta: Meta<typeof Btn> = {
  title: 'UI/Btn',
  component: Btn,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['primary', 'ghost', 'danger', 'success', 'outline', 'warning'],
    },
    loading: { control: 'boolean' },
    disabled: { control: 'boolean' },
    size: { control: 'select', options: ['sm', 'md'] },
  },
};
export default meta;

type Story = StoryObj<typeof Btn>;

export const Primary: Story = {
  args: { children: 'Primary Button', variant: 'primary' },
};

export const Danger: Story = {
  args: { children: 'Delete', variant: 'danger' },
};

export const Loading: Story = {
  args: { children: 'Saving…', variant: 'primary', loading: true },
};

export const Small: Story = {
  args: { children: 'Small', variant: 'ghost', size: 'sm' },
};
