import { expect } from '@playwright/test';

export async function signIn(page, person) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(person + '@example.test');
  await page.getByLabel('Password').fill('workspace-fixture');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Tasks & Workflow', exact:true })).toBeVisible({timeout:20000});
}
