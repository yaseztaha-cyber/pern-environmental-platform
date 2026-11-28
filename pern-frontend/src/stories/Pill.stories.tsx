import type { Meta, StoryObj } from '@storybook/react';
import { Badge } from '../components/ui/index';

const meta: Meta<typeof Badge> = {
  title: 'UI/Badge',
  component: Badge,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['success', 'error', 'warning', 'info'],
    },
    category: { control: 'text' },
  },
};
export default meta;

type Story = StoryObj<typeof Badge>;

export const Excellent: Story = {
  args: { category: 'excellent' },
};

export const Warning: Story = {
  args: { variant: 'warning', children: 'Moderate' },
};

export const Critical: Story = {
  args: { variant: 'error', children: 'Critical Alert' },
};

export const Info: Story = {
  args: { variant: 'info', children: 'Informational' },
};
