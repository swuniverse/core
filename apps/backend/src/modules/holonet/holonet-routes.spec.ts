import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
jest.mock('./holonet.service', () => ({ HolonetService: class HolonetService {} }));
import { HolonetController } from './holonet.controller';

describe('HolonetController routes', () => {
  it('has no pin route, so PATCH holonet/:id/pin answers 404 (STU has no KN pinning)', () => {
    const prototype = HolonetController.prototype as unknown as Record<string, unknown>;
    const routes = Object.getOwnPropertyNames(prototype)
      .map((name) => prototype[name])
      .filter((handler): handler is object => typeof handler === 'function' && Reflect.hasMetadata(METHOD_METADATA, handler))
      .map((handler) => `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)]} ${Reflect.getMetadata(PATH_METADATA, handler)}`);

    expect(routes).toContain('DELETE :id/admin');
    expect(routes.filter((route) => route.includes('pin'))).toEqual([]);
  });
});
