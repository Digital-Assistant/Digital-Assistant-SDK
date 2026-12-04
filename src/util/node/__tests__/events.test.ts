import { on, off, once, trigger } from '../events';

describe('DOM Events', () => {
    let handler: jest.Mock;

    beforeEach(() => {
        handler = jest.fn();
    });

    describe('on', () => {
        it('should attach an event listener', () => {
            on('test-event', handler);
            trigger('test-event', { detail: 'test' });
            expect(handler).toHaveBeenCalledTimes(1);
        });
    });

    describe('off', () => {
        it('should remove an event listener', () => {
            on('test-event', handler);
            off('test-event', handler);
            trigger('test-event', { detail: 'test' });
            expect(handler).not.toHaveBeenCalled();
        });
    });

    describe('once', () => {
        it('should attach an event listener that runs only once', () => {
            once('test-event-once', handler);
            trigger('test-event-once', { detail: 'test1' });
            trigger('test-event-once', { detail: 'test2' });
            expect(handler).toHaveBeenCalledTimes(1);
            expect(handler).toHaveBeenCalledWith(
                expect.objectContaining({ detail: 'test1' }),
            );
        });
    });

    describe('trigger', () => {
        it('should trigger a custom event with data', () => {
            on('test-trigger', handler);
            const eventData = { detail: { message: 'Hello' } };
            trigger('test-trigger', eventData);
            expect(handler).toHaveBeenCalledWith(
                expect.objectContaining({
                    detail: eventData.detail,
                }),
            );
        });
    });

    describe('error handling', () => {
        let consoleErrorSpy: jest.SpyInstance;

        beforeEach(() => {
            consoleErrorSpy = jest
                .spyOn(console, 'error')
                .mockImplementation(() => {});
        });

        afterEach(() => {
            consoleErrorSpy.mockRestore();
            jest.restoreAllMocks();
        });

        it('should not throw when addEventListener throws', () => {
            jest.spyOn(document, 'addEventListener').mockImplementation(() => {
                throw new Error('add failed');
            });
            expect(() => on('err-event', handler)).not.toThrow();
            expect(consoleErrorSpy).toHaveBeenCalled();
        });

        it('should not throw when removeEventListener throws', () => {
            jest.spyOn(document, 'removeEventListener').mockImplementation(
                () => {
                    throw new Error('remove failed');
                },
            );
            expect(() => off('err-event', handler)).not.toThrow();
            expect(consoleErrorSpy).toHaveBeenCalled();
        });

        it('should not throw when dispatchEvent throws', () => {
            jest.spyOn(document, 'dispatchEvent').mockImplementation(() => {
                throw new Error('dispatch failed');
            });
            expect(() => trigger('err-event', { detail: 1 })).not.toThrow();
            expect(consoleErrorSpy).toHaveBeenCalled();
        });

        it('should still unsubscribe once listener when listener throws', () => {
            const throwingListener = jest.fn(() => {
                throw new Error('listener boom');
            });
            once('once-boom', throwingListener);
            expect(() => trigger('once-boom', { detail: 1 })).not.toThrow();
            expect(() => trigger('once-boom', { detail: 2 })).not.toThrow();
            expect(throwingListener).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalled();
        });
    });
});
