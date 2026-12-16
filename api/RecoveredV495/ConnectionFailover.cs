// Remember the working route instead of paying for the same unavailable host on every request.
internal sealed class ConnectionFailover
{
    private int preferred;

    internal async Task<T> Open<T>(int count, Func<int, CancellationToken, Task<T>> connect,
        Func<Exception, bool> transient, Action<int, int, Exception> report, CancellationToken ct,
        Func<TimeSpan, CancellationToken, Task>? delay = null)
    {
        if (count < 1) throw new InvalidOperationException("MSSQL_CONFIG:No existe una conexión de SQL Server utilizable.");
        delay ??= Task.Delay;
        int first = Math.Clamp(Volatile.Read(ref preferred), 0, count - 1);
        Exception? last = null;
        for (int offset = 0; offset < count; offset++)
        {
            int index = (first + offset) % count;
            for (int attempt = 0; attempt < 3; attempt++)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    T result = await connect(index, ct);
                    Volatile.Write(ref preferred, index);
                    return result;
                }
                catch (Exception ex) when (!ct.IsCancellationRequested)
                {
                    last = ex;
                    report(index, attempt + 1, ex);
                    if (!transient(ex) || attempt == 2) break;
                    await delay(TimeSpan.FromMilliseconds(300 * (attempt + 1)), ct);
                }
            }
        }
        System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(last!).Throw();
        throw new InvalidOperationException();
    }
}

internal sealed partial class Database
{
    internal static async Task<T> RetryTransientRead<T>(Func<CancellationToken, Task<T>> operation, CancellationToken ct)
    {
        try
        {
            return await operation(ct);
        }
        catch (Exception error) when (!ct.IsCancellationRequested && IsTransientConnectionFailure(error))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(200), ct);
            return await operation(ct);
        }
    }
}
