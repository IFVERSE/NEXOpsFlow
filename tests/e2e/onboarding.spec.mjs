import {test,expect} from '@playwright/test';

test('confirmed new account creates a workspace, registers an exact host and sees pending DNS proof',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('starter@example.test');
  await page.getByLabel('Password',{exact:true}).fill('workspace-fixture');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByLabel('Workspace name',{exact:true})).toBeVisible({timeout:20000});
  await page.getByLabel('New organization name').fill('Example Studio');
  await page.getByLabel('Workspace name',{exact:true}).fill('Discovery');
  await page.getByRole('button',{name:'Create workspace'}).click();
  await expect(page.getByText('Example Studio · Discovery')).toBeVisible({timeout:15000});
  await page.getByLabel('Website domain').fill('https://WWW.example.com/');
  await page.getByRole('button',{name:'Add website'}).click();
  await expect(page.getByText('_nexopsflow.www.example.com',{exact:true})).toBeVisible();
  await expect(page.getByText(/^nexopsflow-verification=/)).toBeVisible();
  await page.getByRole('button',{name:'Verify DNS'}).click();
  await expect(page.getByText(/Proof not found/)).toBeVisible();
  await expect(page.getByText('Pending verification',{exact:true})).toBeVisible();
});
