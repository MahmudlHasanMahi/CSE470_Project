jest.mock('@nestjs/common', () => ({
  Controller: () => (target) => target,
  Dependencies: () => (target) => target,
  Get: () => () => {},
  Injectable: () => (target) => target,
}));

import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController;

  beforeEach(() => {
    appController = new AppController(new AppService());
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });
});
