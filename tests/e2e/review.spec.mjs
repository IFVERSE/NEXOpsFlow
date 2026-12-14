import {test,expect} from '@playwright/test';
import {signIn} from './session-fixture.mjs';
import {unzipSync,strFromU8} from 'fflate';

test.skip(process.env.NEXOPS_TEST_REVIEW!=='1','Requires isolated review fixtures');
test('developer link returns a signed-in reviewer to the private report',async ({page})=>{
  await page.goto('/seo-review?view=report');
  await expect(page).toHaveURL(/sign-in.*returnTo=seo-report/);
  await page.getByLabel('Email').fill('reviewer@example.test');
  await page.getByLabel('Password',{exact:true}).fill('workspace-fixture');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByText(/Quality gate failed/)).toBeVisible({timeout:20000});
  await expect(page.getByRole('link',{name:'Review public/robots.txt'})).toBeVisible();
});
test('reviewer selects a passing revision and exports only after approval',async ({page})=>{
  await signIn(page,'reviewer');
  await page.getByText('Skip tour',{exact:true}).click();
  await page.goto('/#deliverables');
  await page.getByText('Review files',{exact:true}).first().click();
  await expect(page.getByText('Showing 2 of 2 files')).toBeVisible();
  await page.getByRole('link',{name:'Review public/sitemap.xml'}).click();
  await expect(page.getByRole('button',{name:/Approve v1/})).toBeDisabled();
  await page.getByRole('link',{name:'All files',exact:true}).click();
  await page.getByRole('searchbox').fill('robots');
  await expect(page.getByText('Showing 1 of 2 files')).toBeVisible();
  await page.getByRole('link',{name:'Review public/robots.txt'}).click();
  await page.getByLabel('Review note').fill('Checked test fixture');
  await page.getByRole('button',{name:/Approve v1/}).click();
  await expect(page.getByText('Download approved ZIP')).toBeVisible();
  const link=await page.getByText('Download approved ZIP').getAttribute('href');
  const response=await page.request.get(link);
  expect(response.status()).toBe(200);
  const files=unzipSync(await response.body());
  expect(strFromU8(files['public/robots.txt'])).toBe('corrected fixture');
  expect(JSON.parse(strFromU8(files['manifest.json'])).revision).toBe(2);
  expect((await page.request.get(link.replace('revision=2','revision=1'))).status()).toBe(409);
});
test('member cannot see staged source',async ({page})=>{
  await signIn(page,'member');
  await page.goto('/seo-review');
  await expect(page.getByText('Workspace access denied')).toBeVisible();
  await expect(page.getByText('public/robots.txt')).toHaveCount(0);
});
